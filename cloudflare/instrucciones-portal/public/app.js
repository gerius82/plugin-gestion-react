const state = { role: null, collections: [], instructions: [], selectedCollection: null, query: "" };
let thumbnailPreviewUrl = "";
const $ = (selector) => document.querySelector(selector);

async function api(path, options = {}) {
  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "No se pudo completar la operación");
  return data;
}

function showLogin() {
  $("#login-view").hidden = false;
  $("#library-view").hidden = true;
}

async function loadCatalog() {
  const data = await api("/api/catalog");
  state.role = data.role;
  state.collections = data.collections;
  state.instructions = data.instructions;
  $("#login-view").hidden = true;
  $("#library-view").hidden = false;
  $("#admin-toggle").hidden = state.role !== "admin";
  renderUploadCollections();
  renderScreen();
}

function renderScreen() {
  const selected = state.collections.find((item) => item.id === state.selectedCollection);
  $("#home-view").hidden = Boolean(selected);
  $("#instruction-view").hidden = !selected;
  if (!selected) {
    $("#collection-grid").innerHTML = state.collections.map((item) => {
      const count = state.instructions.filter((instruction) => instruction.collection_id === item.id).length;
      const image = item.has_cover ? `<img src="/api/collections/${item.id}/cover" alt="Portada de ${escapeHtml(item.name)}" />` : "";
      return `<button class="collection-card" data-collection="${item.id}">
        ${image}
        <span class="collection-card-copy"><strong>${escapeHtml(item.name)}</strong><small>${count} instrucciones</small></span>
      </button>`;
    }).join("");
    return;
  }
  $("#selected-collection-title").textContent = selected.name;
  renderCatalog();
}

function renderUploadCollections() {
  $("#upload-collection").innerHTML = state.collections.map((item) =>
    `<option value="${item.id}">${item.name}</option>`
  ).join("");
}

function escapeHtml(value) {
  const node = document.createElement("span");
  node.textContent = value || "";
  return node.innerHTML;
}

function renderCatalog() {
  const query = state.query.toLocaleLowerCase("es");
  const visible = state.instructions.filter((item) => {
    const filterMatch = item.collection_id === state.selectedCollection;
    const searchMatch = !query || item.title.toLocaleLowerCase("es").includes(query);
    return filterMatch && searchMatch;
  });
  $("#empty").hidden = visible.length > 0;
  $("#catalog").innerHTML = visible.map((item) => {
    const edit = state.role === "admin" ? `<button class="edit-button" data-edit="${item.id}" title="Editar instrucción" aria-label="Editar ${escapeHtml(item.title)}">✎</button>` : "";
    const thumbnail = item.has_thumbnail ? `<img class="instruction-cover" src="/api/instructions/${item.id}/thumbnail?v=${encodeURIComponent(item.version)}" alt="Portada de ${escapeHtml(item.title)}" loading="lazy" />` : "";
    return `<article class="card">
      <button class="instruction-link" data-open="${item.id}" aria-label="Ver instrucciones de ${escapeHtml(item.title)}">${thumbnail}</button>
      ${edit}
      <div class="card-body">
        <h3>${escapeHtml(item.title)}</h3>
      </div>
    </article>`;
  }).join("");
}

function resetUpload() {
  if (thumbnailPreviewUrl) URL.revokeObjectURL(thumbnailPreviewUrl);
  thumbnailPreviewUrl = "";
  $("#upload-form").reset();
  $("#instruction-id").value = "";
  $("#admin-title").textContent = "Cargar nueva instrucción";
  $("#pdf-label").textContent = "Archivo PDF";
  $("#upload-pdf").required = true;
  $("#thumbnail-preview").hidden = true;
  $("#thumbnail-preview").removeAttribute("src");
  $("#cancel-edit").hidden = true;
  $("#upload-status").textContent = "";
}

function closeEditor() {
  resetUpload();
  $("#admin-panel").hidden = true;
}

$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("#login-error").textContent = "";
  try {
    await api("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: $("#password").value }) });
    $("#password").value = "";
    await loadCatalog();
  } catch (error) { $("#login-error").textContent = error.message; }
});

$("#logout").addEventListener("click", async () => { await api("/api/logout", { method: "POST" }); showLogin(); });
$("#search").addEventListener("input", (event) => { state.query = event.target.value; renderCatalog(); });
$("#collection-grid").addEventListener("click", (event) => {
  const button = event.target.closest("[data-collection]");
  if (!button) return;
  state.selectedCollection = Number(button.dataset.collection);
  state.query = "";
  $("#search").value = "";
  renderScreen();
});
$("#back-to-collections").addEventListener("click", () => {
  state.selectedCollection = null;
  state.query = "";
  $("#search").value = "";
  renderScreen();
});
$("#catalog").addEventListener("click", (event) => {
  const open = event.target.closest("[data-open]");
  if (open) {
    const item = state.instructions.find((row) => row.id === Number(open.dataset.open));
    $("#pdf-title").textContent = item?.title || "Instrucciones";
    $("#pdf-frame").src = `/api/instructions/${open.dataset.open}/pdf`;
    $("#pdf-dialog").showModal();
    return;
  }
  const edit = event.target.closest("[data-edit]");
  if (edit) {
    const item = state.instructions.find((row) => row.id === Number(edit.dataset.edit));
    resetUpload();
    $("#admin-panel").hidden = false;
    $("#admin-title").textContent = "Editar instrucción";
    $("#instruction-id").value = item.id;
    $("#upload-collection").value = item.collection_id;
    $("#upload-title").value = item.title;
    $("#upload-description").value = item.description;
    $("#upload-order").value = item.sort_order;
    $("#pdf-label").textContent = "Reemplazar PDF (opcional)";
    $("#upload-pdf").required = false;
    if (item.has_thumbnail) {
      $("#thumbnail-preview").src = `/api/instructions/${item.id}/thumbnail?v=${Date.now()}`;
      $("#thumbnail-preview").hidden = false;
    }
    $("#cancel-edit").hidden = false;
    $("#admin-panel").scrollIntoView({ behavior: "smooth" });
  }
});
$("#close-pdf").addEventListener("click", () => { $("#pdf-dialog").close(); $("#pdf-frame").src = "about:blank"; });
$("#admin-toggle").addEventListener("click", () => {
  if ($("#admin-panel").hidden) {
    resetUpload();
    $("#admin-panel").hidden = false;
    $("#admin-panel").scrollIntoView({ behavior: "smooth" });
  } else {
    closeEditor();
  }
});
$("#cancel-edit").addEventListener("click", closeEditor);
$("#upload-thumbnail").addEventListener("change", (event) => {
  if (thumbnailPreviewUrl) URL.revokeObjectURL(thumbnailPreviewUrl);
  const file = event.target.files?.[0];
  if (!file) return;
  thumbnailPreviewUrl = URL.createObjectURL(file);
  $("#thumbnail-preview").src = thumbnailPreviewUrl;
  $("#thumbnail-preview").hidden = false;
});
$("#upload-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const status = $("#upload-status");
  const form = new FormData(event.currentTarget);
  const selectedCollection = Number(form.get("collection_id"));
  const thumbnail = $("#upload-thumbnail").files?.[0];
  status.textContent = "Guardando la instrucción…";
  try {
    const result = await api("/api/admin/upload", { method: "POST", body: form });
    if (thumbnail) {
      status.textContent = "Guardando la portada…";
      const asset = new FormData();
      asset.set("kind", "instruction-thumbnail");
      asset.set("id", String(result.id));
      asset.set("file", thumbnail);
      await api("/api/admin/asset", { method: "POST", body: asset });
    }
    status.textContent = "Instrucción guardada correctamente.";
    await loadCatalog();
    state.selectedCollection = selectedCollection;
    renderScreen();
    setTimeout(closeEditor, 900);
  } catch (error) { status.textContent = error.message; }
});

api("/api/me").then(loadCatalog).catch(showLogin);
