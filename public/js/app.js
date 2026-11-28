let token = sessionStorage.getItem("dm-token");
let currentUser = null;
let passwordPromptResolver = null;

const $ = (selector) => document.querySelector(selector);
const content = $("#content");

async function api(path, options = {}) {
  const { editPassword, ...requestOptions } = options;
  const headers = { "Content-Type": "application/json", ...(requestOptions.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (editPassword) headers["X-Edit-Password"] = editPassword;
  const response = await fetch(path, { ...requestOptions, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "No fue posible completar la accion");
  return data;
}
function toast(message, isError = false) {
  const item = document.createElement("div"); item.className = "toast"; item.textContent = message;
  if (isError) item.style.background = "#a91f1f";
  $("#toastRegion").appendChild(item); setTimeout(() => item.remove(), 3500);
}
function escapeHtml(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c])); }
function openModal(title, body) {
  const previousBody = $("#modalBody");
  const freshBody = previousBody.cloneNode(false);
  freshBody.innerHTML = body;
  previousBody.replaceWith(freshBody);
  $("#modalTitle").textContent = title;
  $("#modal").hidden = false;
}
function closeModal() {
  $("#modal").hidden = true;
  if (passwordPromptResolver) {
    const resolve = passwordPromptResolver;
    passwordPromptResolver = null;
    resolve(null);
  }
}
function requestEditPassword(action) {
  return new Promise(resolve => {
    openModal("Confirmacion requerida", `<form id="editPasswordForm" class="form-grid"><p class="full">Ingresa la contrasena para ${escapeHtml(action)}.</p><label class="full">Contrasena<input name="password" type="password" required autocomplete="current-password"></label><button class="primary" type="submit">Continuar</button><button class="secondary cancel-password" type="button">Cancelar</button></form>`);
    passwordPromptResolver = resolve;
    $("#modalBody").addEventListener("submit", event => {
      if (event.target.id !== "editPasswordForm") return;
      event.preventDefault();
      const password = new FormData(event.target).get("password");
      const finish = passwordPromptResolver;
      passwordPromptResolver = null;
      $("#modal").hidden = true;
      finish(password);
    });
    $("#modalBody").querySelector(".cancel-password").addEventListener("click", closeModal);
  });
}
async function deleteRecord(path, id, label, refresh) {
  const password = await requestEditPassword(`eliminar ${label}`);
  if (!password || !confirm(`¿Seguro que deseas eliminar ${label}?`)) return;
  try {
    await api(`${path}/${encodeURIComponent(id)}`, { method: "DELETE", editPassword: password });
    toast(`${label} eliminado`);
    await refresh();
  } catch (error) { toast(error.message, true); }
}
function readPhoto(file) {
  if (!file) return Promise.resolve(null);
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return Promise.reject(new Error("La foto debe ser JPG, PNG o WebP"));
  if (file.size > 1024 * 1024) return Promise.reject(new Error("La foto no puede superar 1 MB"));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("No se pudo leer la foto"));
    reader.readAsDataURL(file);
  });
}
$("#closeModal").addEventListener("click", closeModal);
$("#modal").addEventListener("click", e => { if (e.target === $("#modal")) closeModal(); });
$("#scheduleLink").addEventListener("click", async () => {
  $("#loginView").hidden = true;
  $("#publicScheduleView").hidden = false;
  try {
    const appointments = await api("/api/public/appointments");
    $("#publicScheduleContent").innerHTML = table(["Fecha", "Hora", "Profesional", "Estado"], appointments.map(a => `<tr><td>${escapeHtml(a.date)}</td><td>${escapeHtml(a.time)}</td><td>${escapeHtml(a.professional)}</td><td>${escapeHtml(a.status)}</td></tr>`).join("") || '<tr><td colspan="4" class="empty">No hay horarios publicados</td></tr>');
  } catch (error) { $("#publicScheduleContent").innerHTML = `<div class="alert error">${escapeHtml(error.message)}</div>`; }
});
$("#backToLogin").addEventListener("click", () => { $("#publicScheduleView").hidden = true; $("#loginView").hidden = false; });

async function login(email, password) {
  const result = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
  token = result.token; currentUser = result.user; sessionStorage.setItem("dm-token", token);
  $("#loginView").hidden = true; $("#appView").hidden = false;
  buildNavigation(); route(modulesByRole[currentUser.role].includes("dashboard") ? "dashboard" : "appointments");
}
$("#loginForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  $("#loginError").hidden = true;
  try { await login(form.get("email"), form.get("password")); } catch (error) { $("#loginError").textContent = error.message; $("#loginError").hidden = false; }
});
async function logout() {
  try { await api("/api/auth/logout", { method: "POST" }); } catch (_) {}
  token = null; currentUser = null; sessionStorage.removeItem("dm-token"); $("#appView").hidden = true; $("#publicScheduleView").hidden = true; $("#loginView").hidden = false;
}
$("#logoutBtn").addEventListener("click", logout);
$("#menuBtn").addEventListener("click", () => $(".sidebar").classList.toggle("open"));

const modulesByRole = {
  Administrador: ["dashboard","users","requests","customers","products","suppliers","purchases","sales","movements","appointments","catalog","reports","profile"],
  Empleado: ["dashboard","customers","products","purchases","sales","movements","appointments","profile"],
  Enfermera: ["dashboard","sales","appointments","customers","profile"]
};
const labels = { dashboard:"Panel", users:"Usuarios", requests:"Solicitudes", customers:"Clientes", products:"Productos", suppliers:"Proveedores", purchases:"Compras", sales:"Ventas", movements:"Movimientos", appointments:"Citas", catalog:"Catalogo", reports:"Reportes", profile:"Mi perfil" };
function buildNavigation() {
  const modules = modulesByRole[currentUser.role] || [];
  $("#mainNav").innerHTML = modules.map(name => `<button class="nav-item" data-route="${name}">${labels[name]}</button>`).join("");
  $("#mainNav").querySelectorAll("[data-route]").forEach(button => button.addEventListener("click", () => route(button.dataset.route)));
  $("#currentUser").textContent = `${currentUser.name} · ${currentUser.role}`;
}

async function route(name) {
  const allowedModules = modulesByRole[currentUser.role] || [];
  if (!allowedModules.includes(name)) {
    toast("Tu rol no tiene acceso a este modulo", true);
    return;
  }
  document.querySelectorAll(".nav-item").forEach(el => el.classList.toggle("active", el.dataset.route === name));
  $("#pageTitle").textContent = labels[name] || "Panel";
  $(".sidebar").classList.remove("open");
  const renderers = { dashboard:renderDashboard, users:renderUsers, requests:renderRequests, customers:renderCustomers, products:renderProducts, suppliers:renderSuppliers, purchases:renderPurchases, sales:renderSales, movements:renderMovements, appointments:renderAppointments, catalog:renderCatalog, reports:renderReports, profile:renderProfile };
  await (renderers[name] || renderDashboard)();
}

function table(headers, rows) { return `<div class="table-wrap"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join("")}</tr></thead><tbody>${rows || ""}</tbody></table></div>`; }
function salesChart(salesByDay) {
  if (!salesByDay.length) return '<div class="empty">Aún no hay ventas registradas para graficar.</div>';
  const width = 720, height = 250, left = 58, right = 18, top = 18, bottom = 40;
  const max = Math.max(...salesByDay.map(sale => sale.revenue), 1);
  const points = salesByDay.map((sale, index) => {
    const x = left + index * ((width - left - right) / Math.max(salesByDay.length - 1, 1));
    const y = top + (height - top - bottom) * (1 - sale.revenue / max);
    return { x, y, sale };
  });
  const polyline = points.map(point => `${point.x},${point.y}`).join(" ");
  const labels = points.map(point => `<text x="${point.x}" y="${height - 12}" text-anchor="middle">${escapeHtml(point.sale.date.slice(5))}</text>`).join("");
  const dots = points.map(point => `<circle cx="${point.x}" cy="${point.y}" r="5"><title>${escapeHtml(point.sale.date)}: $${Number(point.sale.revenue).toLocaleString("es-CO")}</title></circle>`).join("");
  return `<svg class="sales-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Ventas por fecha"><line x1="${left}" y1="${top}" x2="${left}" y2="${height-bottom}"></line><line x1="${left}" y1="${height-bottom}" x2="${width-right}" y2="${height-bottom}"></line><polyline points="${polyline}"></polyline>${dots}${labels}<text x="8" y="${top+5}">$${Math.round(max).toLocaleString("es-CO")}</text><text x="8" y="${height-bottom}">$0</text></svg>`;
}
async function renderDashboard() {
  content.innerHTML = `<div class="stats">Cargando...</div>`;
  try {
    const [d, analytics] = await Promise.all([api("/api/dashboard"), api("/api/dashboard/analytics")]);
    const metrics = currentUser.role === "Administrador"
      ? [["Productos",d.totalProducts],["Disponibles",d.availableProducts],["Bajo inventario",d.lowStockProducts],["Proximos a vencer",d.expiringProducts],["Ventas",d.totalSales],["Compras",d.purchaseCount],["Citas pendientes",d.pendingAppointments],["Solicitudes",d.pendingRequests]]
      : currentUser.role === "Empleado"
        ? [["Productos",d.totalProducts],["Disponibles",d.availableProducts],["Bajo inventario",d.lowStockProducts],["Ventas",d.totalSales],["Citas pendientes",d.pendingAppointments]]
        : [["Ventas",d.totalSales],["Citas pendientes",d.pendingAppointments]];
    const adminMetrics = currentUser.role === "Administrador" ? `
      <article class="stat"><span>Empleado con más ventas</span><strong>${analytics.topEmployee?escapeHtml(analytics.topEmployee.name):"Sin datos"}</strong><small>${analytics.topEmployee?`${analytics.topEmployee.salesCount} ventas`:"Aún no hay ventas"}</small></article>
      <article class="stat"><span>Cliente más frecuente</span><strong>${analytics.frequentCustomer?escapeHtml(analytics.frequentCustomer.name):"Sin datos"}</strong><small>${analytics.frequentCustomer?`${analytics.frequentCustomer.visits} compras`:"Aún no hay compras"}</small></article>` : "";
    content.innerHTML = `<div class="dashboard-heading"><h2>Panel de control</h2><div><button id="refreshDashboard" class="secondary">Actualizar</button><button id="dashboardLogoutBtn" class="danger">Cerrar sesión</button></div></div>
      <div class="stats">${metrics.map(([label,value])=>`<article class="stat"><span>${label}</span><strong>${value}</strong></article>`).join("")}</div>
      <section class="analytics-grid">
        <article class="panel chart-panel"><div class="panel-head"><h3>Ventas por fecha</h3></div>${salesChart(analytics.salesByDay)}</article>
        <article class="panel"><h3>Producto más vendido</h3><strong class="metric-value">${analytics.topProduct?escapeHtml(analytics.topProduct.name):"Sin datos"}</strong><p>${analytics.topProduct?`${analytics.topProduct.units} unidades vendidas`:"Aún no hay ventas registradas"}</p></article>
        <article class="panel"><h3>Producto menos vendido</h3><strong class="metric-value">${analytics.leastSoldProduct?escapeHtml(analytics.leastSoldProduct.name):"Sin datos"}</strong><p>${analytics.leastSoldProduct?`${analytics.leastSoldProduct.units} unidades vendidas`:"Aún no hay ventas registradas"}</p></article>
        ${adminMetrics}
      </section>`;
    $("#refreshDashboard").addEventListener("click", renderDashboard);
    $("#dashboardLogoutBtn").addEventListener("click", logout);
  } catch (error) { content.innerHTML = `<div class="alert error">${error.message}</div>`; }
}

async function renderUsers() {
  content.innerHTML = `<div class="panel"><div class="panel-head"><h2>Usuarios</h2><button class="primary" style="width:auto" id="newUser">Nuevo usuario</button></div></div>`;
  const users = await api("/api/users");
  const panel = $(".panel");
  panel.insertAdjacentHTML("beforeend", table(["Foto","Nombre","Correo","Rol","Estado","Accion"], users.map(u=>`<tr><td>${u.photo?`<img class="avatar" src="${escapeHtml(u.photo)}" alt="Foto de ${escapeHtml(u.name)}">`:"—"}</td><td>${escapeHtml(u.name)}</td><td>${escapeHtml(u.email)}</td><td>${escapeHtml(u.role)}</td><td><span class="badge ${u.active?"success":"danger"}">${u.active?"Activo":"Inactivo"}</span></td><td><button class="icon-btn edit-user" data-id="${escapeHtml(u.id)}" aria-label="Editar ${escapeHtml(u.name)}" title="Editar">✎</button> <button class="icon-btn danger delete-user" data-id="${escapeHtml(u.id)}" aria-label="Eliminar ${escapeHtml(u.name)}" title="Eliminar">🗑</button></td></tr>`).join("")));
  const userForm = (user = {}) => `<form id="userForm" class="form-grid">
    <label>Nombre<input name="name" required value="${escapeHtml(user.name || "")}"></label>
    <label>Correo<input name="email" type="email" required value="${escapeHtml(user.email || "")}"></label>
    ${user.id ? "" : '<label>Contrasena<input name="password" type="password" required minlength="8"></label>'}
    <label>Rol<select name="role">${["Administrador","Empleado","Enfermera","Cliente"].map(role=>`<option ${user.role===role?"selected":""}>${role}</option>`).join("")}</select></label>
    <label>Foto de perfil (JPG, PNG o WebP, maximo 1 MB)<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label>
    <label>Estado<select name="active"><option value="true" ${user.active!==false?"selected":""}>Activo</option><option value="false" ${user.active===false?"selected":""}>Inactivo</option></select></label>
    ${user.photo?`<div class="full"><img class="avatar avatar-large" src="${escapeHtml(user.photo)}" alt="Foto actual"></div>`:""}
    <button class="primary full" type="submit">${user.id?"Guardar cambios":"Crear usuario"}</button></form>`;
  const showUserForm = (user, editPassword) => {
    openModal(user ? "Editar usuario" : "Nuevo usuario", userForm(user));
    $("#modalBody").addEventListener("submit", async event => {
      if (event.target.id !== "userForm") return;
      event.preventDefault();
      const submit = event.target.querySelector('[type="submit"]');
      submit.disabled = true;
      try {
        const values = Object.fromEntries(new FormData(event.target));
        const photo = await readPhoto(event.target.elements.photo.files[0]);
        delete values.photo;
        if (photo) values.photo = photo;
        values.active = values.active === "true";
        const endpoint = user ? `/api/users/${encodeURIComponent(user.id)}` : "/api/users";
        await api(endpoint, { method: user ? "PUT" : "POST", body: JSON.stringify(values), editPassword });
        closeModal(); toast(user ? "Usuario actualizado" : "Usuario creado"); await renderUsers();
      } catch (error) {
        submit.disabled = false;
        toast(error.message, true);
      }

    });
  };
  $("#newUser").addEventListener("click",()=>showUserForm());
  content.querySelectorAll(".edit-user").forEach(button=>button.addEventListener("click",async()=>{
    const user=users.find(item=>item.id===button.dataset.id);
    const password=await requestEditPassword(`editar a ${user.name}`);
    if(password)showUserForm(user,password);
  }));
  content.querySelectorAll(".delete-user").forEach(button=>button.addEventListener("click",()=>deleteRecord("/api/users",button.dataset.id,"este usuario",renderUsers)));
}
async function renderProfile() {
  const { user } = await api("/api/profile");
  content.innerHTML = `<div class="panel profile-panel"><h2>Mi perfil</h2>${user.photo?`<img class="avatar avatar-large" src="${escapeHtml(user.photo)}" alt="Foto de perfil">`:""}<p><strong>Nombre:</strong> ${escapeHtml(user.name)}</p><p><strong>Correo:</strong> ${escapeHtml(user.email)}</p><p><strong>Rol:</strong> ${escapeHtml(user.role)}</p><button id="editProfile" class="secondary">✎ Editar perfil</button></div>`;
  $("#editProfile").addEventListener("click", async () => {
    const password = await requestEditPassword("editar tu perfil");
    if (!password) return;
    openModal("Editar mi perfil", `<form id="profileForm" class="form-grid"><label>Nombre<input name="name" required value="${escapeHtml(user.name)}"></label><label>Correo<input name="email" type="email" required value="${escapeHtml(user.email)}"></label><label class="full">Foto (JPG, PNG o WebP; maximo 1 MB)<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label><button class="primary full">Guardar cambios</button></form>`);
    $("#modalBody").addEventListener("submit", async event => {
      if (event.target.id !== "profileForm") return;
      event.preventDefault();
      try {
        const values = Object.fromEntries(new FormData(event.target));
        const photo = await readPhoto(event.target.elements.photo.files[0]);
        delete values.photo;
        if (photo) values.photo = photo;
        const result = await api("/api/profile", { method: "PUT", body: JSON.stringify(values), editPassword: password });
        currentUser = result.user;
        $("#currentUser").textContent = `${currentUser.name} · ${currentUser.role}`;
        closeModal(); toast("Perfil actualizado"); await renderProfile();
      } catch (error) { toast(error.message, true); }
    });
  });
}
async function renderRequests() {
  const requests = await api("/api/registration-requests");
  content.innerHTML = `<div class="panel"><h2>Solicitudes de registro</h2>${table(["Solicitante","Correo","Estado","Accion"],requests.map(r=>`<tr><td>${escapeHtml(r.name)}</td><td>${escapeHtml(r.email)}</td><td>${r.status}</td><td>${r.status==="Pendiente"?`<button class="secondary" data-decision="Aprobada" data-id="${r.id}">Aprobar</button> <button class="danger" data-decision="Rechazada" data-id="${r.id}">Rechazar</button>`:"-"}</td></tr>`).join(""))}</div>`;
  content.querySelectorAll("[data-decision]").forEach(btn=>btn.addEventListener("click",async()=>{try{await api(`/api/registration-requests/${btn.dataset.id}/decision`,{method:"POST",body:JSON.stringify({decision:btn.dataset.decision})});toast("Solicitud procesada");renderRequests()}catch(error){toast(error.message,true)}}));
}

async function renderCustomers(){await simpleCollection("/api/customers","Clientes","customer");}
async function renderSuppliers(){await simpleCollection("/api/suppliers","Proveedores","supplier");}
async function simpleCollection(path,title,type) {
  const rows=await api(path);
  const canManage=currentUser.role==="Administrador"||(path==="/api/customers"&&currentUser.role==="Empleado");
  content.innerHTML=`<div class="panel"><div class="panel-head"><h2>${title}</h2>${canManage?'<button class="primary" style="width:auto" id="newSimple">Nuevo</button>':""}</div>${table(["Nombre","Correo","Telefono","Estado",...(canManage?["Accion"]:[])],rows.map(r=>`<tr><td>${escapeHtml(r.name)}</td><td>${escapeHtml(r.email||"-")}</td><td>${escapeHtml(r.phone||"-")}</td><td>${r.active?"Activo":"Inactivo"}${canManage?`</td><td><button class="icon-btn edit-simple" data-id="${escapeHtml(r.id)}" aria-label="Editar ${escapeHtml(r.name)}" title="Editar">✎</button> <button class="icon-btn danger delete-simple" data-id="${escapeHtml(r.id)}" aria-label="Eliminar ${escapeHtml(r.name)}" title="Eliminar">🗑</button>`:""}</td></tr>`).join(""))}</div>`;
  const showForm = (row, editPassword) => {
    openModal(`${row?"Editar":"Nuevo"} ${type}`,`<form id="simpleForm" class="form-grid"><label>Nombre<input name="name" required value="${escapeHtml(row?.name||"")}"></label><label>Correo<input name="email" type="email" value="${escapeHtml(row?.email||"")}"></label><label>Telefono<input name="phone" value="${escapeHtml(row?.phone||"")}"></label><label>Estado<select name="active"><option value="true" ${row?.active!==false?"selected":""}>Activo</option><option value="false" ${row?.active===false?"selected":""}>Inactivo</option></select></label><button class="primary full">${row?"Guardar cambios":"Crear"}</button></form>`);
    $("#modalBody").addEventListener("submit",async e=>{if(e.target.id!=="simpleForm")return;e.preventDefault();try{const data=Object.fromEntries(new FormData(e.target));data.active=data.active==="true";await api(row?`${path}/${encodeURIComponent(row.id)}`:path,{method:row?"PUT":"POST",body:JSON.stringify(data),editPassword});closeModal();toast(row?`${title} actualizado`:`${title} creado`);await simpleCollection(path,title,type)}catch(error){toast(error.message,true)}});
  };
  if(canManage){
    $("#newSimple").addEventListener("click",()=>showForm());
    content.querySelectorAll(".edit-simple").forEach(button=>button.addEventListener("click",async()=>{
      const row=rows.find(item=>item.id===button.dataset.id);
      const password=await requestEditPassword(`editar ${row.name}`);
      if(password)showForm(row,password);
    }));
    content.querySelectorAll(".delete-simple").forEach(button=>button.addEventListener("click",()=>deleteRecord(path,button.dataset.id,`este registro de ${type}`,()=>simpleCollection(path,title,type))));
  }
}

async function renderProducts(){
  const [products,categories]=await Promise.all([api("/api/products"),api("/api/categories")]);
  const canManage=currentUser.role==="Administrador";
  content.innerHTML=`<div class="panel"><div class="panel-head"><h2>Productos</h2><div class="toolbar"><input id="productSearch" placeholder="Buscar"><select id="categoryFilter"><option value="">Todas las categorias</option>${categories.map(c=>`<option>${c}</option>`).join("")}</select></div>${canManage?'<button class="primary" style="width:auto" id="newProduct">Nuevo producto</button>':""}</div><div id="productTable"></div></div>`;
  const draw=()=>{const search=$("#productSearch").value.toLowerCase(),category=$("#categoryFilter").value;const filtered=products.filter(p=>(!search||JSON.stringify(p).toLowerCase().includes(search))&&(!category||p.category===category));$("#productTable").innerHTML=table(["Codigo","Nombre","Categoria","Precio venta","Existencia","Estado",...(canManage?["Accion"]:[])],filtered.map(p=>`<tr><td>${escapeHtml(p.code)}</td><td>${escapeHtml(p.name)}</td><td>${escapeHtml(p.category)}</td><td>$${Number(p.salePrice).toLocaleString("es-CO")}</td><td>${p.quantity}${p.quantity<=p.minStock?' <span class="badge danger">Bajo</span>':''}</td><td>${p.active?"Activo":"Inactivo"}${canManage?`</td><td><button class="icon-btn edit-product" data-id="${escapeHtml(p.id)}" aria-label="Editar ${escapeHtml(p.name)}" title="Editar">✎</button> <button class="icon-btn danger delete-product" data-id="${escapeHtml(p.id)}" aria-label="Eliminar ${escapeHtml(p.name)}" title="Eliminar">🗑</button>`:""}</td></tr>`).join("")||`<tr><td colspan="${canManage?7:6}" class="empty">No hay resultados</td></tr>`);if(canManage){
    $("#productTable").querySelectorAll(".edit-product").forEach(button=>button.addEventListener("click",async()=>{const product=products.find(item=>item.id===button.dataset.id);const password=await requestEditPassword(`editar ${product.name}`);if(password)showProductForm(product,password)}));
    $("#productTable").querySelectorAll(".delete-product").forEach(button=>button.addEventListener("click",()=>deleteRecord("/api/products",button.dataset.id,"este producto",renderProducts)));
  }};draw();
  $("#productSearch").addEventListener("input",draw);$("#categoryFilter").addEventListener("change",draw);
  const showProductForm=(product,editPassword)=>{openModal(product?"Editar producto":"Nuevo producto",`<form id="productForm" class="form-grid"><label>Codigo<input name="code" required value="${escapeHtml(product?.code||"")}"></label><label>Nombre<input name="name" required value="${escapeHtml(product?.name||"")}"></label><label>Descripcion<textarea name="description">${escapeHtml(product?.description||"")}</textarea></label><label>Categoria<select name="category">${categories.map(c=>`<option ${product?.category===c?"selected":""}>${c}</option>`).join("")}</select></label><label>Precio compra<input name="purchasePrice" type="number" min="0" required value="${product?.purchasePrice??""}"></label><label>Precio venta<input name="salePrice" type="number" min="0" required value="${product?.salePrice??""}"></label><label>Cantidad<input name="quantity" type="number" min="0" required value="${product?.quantity??""}"></label><label>Stock minimo<input name="minStock" type="number" min="0" required value="${product?.minStock??""}"></label><label>Estado<select name="active"><option value="true" ${product?.active!==false?"selected":""}>Activo</option><option value="false" ${product?.active===false?"selected":""}>Inactivo</option></select></label><label class="full">Vencimiento<input name="expirationDate" type="date" value="${escapeHtml(product?.expirationDate||"")}"></label><button class="primary full">${product?"Guardar cambios":"Crear"}</button></form>`);
    $("#modalBody").addEventListener("submit",async e=>{if(e.target.id!=="productForm")return;e.preventDefault();try{const data=Object.fromEntries(new FormData(e.target));data.active=data.active==="true";for(const key of ["purchasePrice","salePrice","quantity","minStock"])data[key]=Number(data[key]);await api(product?`/api/products/${encodeURIComponent(product.id)}`:"/api/products",{method:product?"PUT":"POST",body:JSON.stringify(data),editPassword});closeModal();toast(product?"Producto actualizado":"Producto creado");await renderProducts()}catch(error){toast(error.message,true)}});
  };
  if(canManage) $("#newProduct").addEventListener("click",()=>showProductForm(null));
}

async function renderPurchases(){
  const [purchases,suppliers,products]=await Promise.all([api("/api/purchases"),api("/api/suppliers"),api("/api/products")]);
  content.innerHTML=`<div class="panel"><div class="panel-head"><h2>Compras</h2><button class="primary" style="width:auto" id="newPurchase">Registrar compra</button></div>${table(["Fecha","Proveedor","Total","Productos"],purchases.map(p=>`<tr><td>${new Date(p.date).toLocaleString("es-CO")}</td><td>${escapeHtml(p.supplierId)}</td><td>$${Number(p.total).toLocaleString("es-CO")}</td><td>${p.items.length}</td></tr>`).join("")||`<tr><td colspan="4" class="empty">Sin compras registradas</td></tr>`)}</div>`;
  $("#newPurchase").addEventListener("click",()=>openModal("Registrar compra",`<form id="purchaseForm" class="form-grid"><label>Proveedor<select name="supplierId">${suppliers.map(s=>`<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("")}</select></label><label>Producto<select name="productId">${products.map(p=>`<option value="${p.id}">${escapeHtml(p.name)}</option>`).join("")}</select></label><label>Cantidad<input name="quantity" type="number" min="1" required></label><label>Motivo<input name="reason"></label><button class="primary full">Confirmar compra</button></form>`));
  $("#modalBody").addEventListener("submit",async e=>{if(e.target.id!=="purchaseForm")return;e.preventDefault();const d=Object.fromEntries(new FormData(e.target));try{await api("/api/purchases",{method:"POST",body:JSON.stringify({supplierId:d.supplierId,reason:d.reason,items:[{productId:d.productId,quantity:Number(d.quantity)}]})});closeModal();toast("Compra registrada");renderPurchases()}catch(error){toast(error.message,true)}},{once:false});
}
async function renderSales(){
  const [sales,products,customers]=await Promise.all([api("/api/sales"),api("/api/products"),api("/api/customers")]);
  content.innerHTML=`<div class="panel"><div class="panel-head"><h2>Ventas</h2><button class="primary" style="width:auto" id="newSale">Registrar venta</button></div>${table(["Fecha","Cliente","Total","Productos"],sales.map(s=>`<tr><td>${new Date(s.date).toLocaleString("es-CO")}</td><td>${escapeHtml(s.customerId||"Consumidor general")}</td><td>$${Number(s.total).toLocaleString("es-CO")}</td><td>${s.items.length}</td></tr>`).join("")||`<tr><td colspan="4" class="empty">Sin ventas registradas</td></tr>`)}</div>`;
  $("#newSale").addEventListener("click",()=>openModal("Registrar venta",`<form id="saleForm" class="form-grid"><label>Cliente<select name="customerId"><option value="">Consumidor general</option>${customers.map(c=>`<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("")}</select></label><label>Producto<select name="productId">${products.map(p=>`<option value="${p.id}">${escapeHtml(p.name)}</option>`).join("")}</select></label><label>Cantidad<input name="quantity" type="number" min="1" required></label><button class="primary full">Confirmar venta</button></form>`));
  $("#modalBody").addEventListener("submit",async e=>{if(e.target.id!=="saleForm")return;e.preventDefault();const d=Object.fromEntries(new FormData(e.target));try{await api("/api/sales",{method:"POST",body:JSON.stringify({customerId:d.customerId||null,items:[{productId:d.productId,quantity:Number(d.quantity)}]})});closeModal();toast("Venta registrada");renderSales()}catch(error){toast(error.message,true)}},{once:false});
}
async function renderMovements(){
  const [movements,products]=await Promise.all([api("/api/movements"),api("/api/products")]);
  content.innerHTML=`<div class="panel"><div class="panel-head"><h2>Movimientos</h2><button class="primary" style="width:auto" id="newMovement">Ajustar inventario</button></div>${table(["Fecha","Producto","Tipo","Cantidad","Responsable","Motivo"],movements.map(m=>`<tr><td>${new Date(m.date).toLocaleString("es-CO")}</td><td>${escapeHtml(m.productName)}</td><td>${m.type}</td><td>${m.quantity}</td><td>${escapeHtml(m.responsible)}</td><td>${escapeHtml(m.reason)}</td></tr>`).join("")||`<tr><td colspan="6" class="empty">Sin movimientos registrados</td></tr>`)}</div>`;
  $("#newMovement").addEventListener("click",()=>openModal("Ajustar inventario",`<form id="movementForm" class="form-grid"><label>Producto<select name="productId">${products.map(p=>`<option value="${p.id}">${escapeHtml(p.name)}</option>`).join("")}</select></label><label>Tipo<select name="type"><option>Entrada</option><option>Salida</option></select></label><label>Cantidad<input name="quantity" type="number" min="1" required></label><label>Motivo<input name="reason" required></label><button class="primary full">Registrar</button></form>`));
  $("#modalBody").addEventListener("submit",async e=>{if(e.target.id!=="movementForm")return;e.preventDefault();try{await api("/api/movements",{method:"POST",body:JSON.stringify({...Object.fromEntries(new FormData(e.target)),quantity:Number(e.target.quantity.value)})});closeModal();toast("Movimiento registrado");renderMovements()}catch(error){toast(error.message,true)}},{once:false});
}

async function renderAppointments(){
  const appointments=await api("/api/appointments");
  content.innerHTML=`<div class="panel"><div class="panel-head"><h2>Citas y horarios</h2><button class="primary" style="width:auto" id="newAppointment">Registrar cita</button></div>${table(["Fecha","Hora","Cliente","Profesional","Estado","Accion"],appointments.map(a=>`<tr><td>${escapeHtml(a.date)}</td><td>${escapeHtml(a.time)}</td><td>${escapeHtml(a.customerName)}</td><td>${escapeHtml(a.professional)}</td><td><span class="badge">${a.status}</span></td><td><button class="icon-btn edit-appointment" data-id="${escapeHtml(a.id)}" aria-label="Editar cita" title="Editar">✎</button> <button class="icon-btn danger delete-appointment" data-id="${escapeHtml(a.id)}" aria-label="Eliminar cita" title="Eliminar">🗑</button></td></tr>`).join("")||`<tr><td colspan="6" class="empty">Sin citas registradas</td></tr>`)}</div>`;
  const appointmentForm = (appointment) => {
    openModal(appointment?"Editar cita":"Nueva cita",`<form id="appointmentForm" class="form-grid"><label>Cliente<input name="customerName" required value="${escapeHtml(appointment?.customerName||"")}"></label><label>Profesional<input name="professional" required value="${escapeHtml(appointment?.professional||"")}"></label><label>Fecha<input name="date" type="date" required value="${escapeHtml(appointment?.date||"")}"></label><label>Hora<input name="time" type="time" required value="${escapeHtml(appointment?.time||"")}"></label><label>Estado<select name="status">${["Pendiente","Confirmada","Atendida","Cancelada"].map(status=>`<option ${appointment?.status===status?"selected":""}>${status}</option>`).join("")}</select></label><label class="full">Notas<textarea name="notes">${escapeHtml(appointment?.notes||"")}</textarea></label><button class="primary full">${appointment?"Guardar cambios":"Crear"}</button></form>`);
    $("#modalBody").addEventListener("submit",async e=>{if(e.target.id!=="appointmentForm")return;e.preventDefault();try{await api(appointment?`/api/appointments/${encodeURIComponent(appointment.id)}`:"/api/appointments",{method:appointment?"PUT":"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target))),editPassword:appointment?.editPassword});closeModal();toast(appointment?"Cita actualizada":"Cita creada");await renderAppointments()}catch(error){toast(error.message,true)}});
  };
  $("#newAppointment").addEventListener("click",()=>appointmentForm(null));
  content.querySelectorAll(".edit-appointment").forEach(button=>button.addEventListener("click",async()=>{
    const appointment=appointments.find(item=>item.id===button.dataset.id);
    const password=await requestEditPassword("editar la cita");
    if(password)appointmentForm({...appointment,editPassword:password});
  }));
  content.querySelectorAll(".delete-appointment").forEach(button=>button.addEventListener("click",()=>deleteRecord("/api/appointments",button.dataset.id,"esta cita",renderAppointments)));
}
async function renderCatalog(){
  const [products,categories]=await Promise.all([api("/api/catalog"),api("/api/categories").catch(()=>[])]);
  content.innerHTML=`<div class="panel"><div class="panel-head"><h2>Catalogo</h2><div class="toolbar"><input id="catalogSearch" placeholder="Buscar"><select id="catalogCategory"><option value="">Todas</option>${categories.map(c=>`<option>${c}</option>`).join("")}</select></div></div><div id="catalogGrid"></div></div>`;
  const draw=()=>{const search=$("#catalogSearch").value.toLowerCase(),category=$("#catalogCategory").value;const rows=products.filter(p=>(!search||p.name.toLowerCase().includes(search))&&(!category||p.category===category));$("#catalogGrid").innerHTML=table(["Producto","Categoria","Precio","Disponibilidad","Accion"],rows.map(p=>`<tr><td>${escapeHtml(p.name)}</td><td>${p.category}</td><td>$${Number(p.salePrice).toLocaleString("es-CO")}</td><td>${p.quantity>0?"Disponible":"Agotado"}</td><td>${p.quantity>0&&currentUser.role==="Cliente"?`<button class="secondary" data-request="${p.id}">Solicitar</button>`:"-"}</td></tr>`).join("")||`<tr><td colspan="5" class="empty">No hay productos</td></tr>`);$("#catalogGrid").querySelectorAll("[data-request]").forEach(b=>b.addEventListener("click",async()=>{try{await api("/api/catalog/requests",{method:"POST",body:JSON.stringify({productId:b.dataset.request,quantity:1})});toast("Solicitud registrada")}catch(error){toast(error.message,true)}}));};draw();
  $("#catalogSearch").addEventListener("input",draw);$("#catalogCategory").addEventListener("change",draw);
}
async function renderMyRequests(){const rows=await api("/api/catalog/requests");content.innerHTML=`<div class="panel"><h2>Mis solicitudes</h2>${table(["Producto","Cantidad","Estado","Fecha"],rows.map(r=>`<tr><td>${escapeHtml(r.productName)}</td><td>${r.quantity}</td><td>${r.status}</td><td>${new Date(r.date).toLocaleDateString("es-CO")}</td></tr>`).join(""))}</div>`;}
async function renderReports(){
  content.innerHTML=`<div class="panel"><h2>Reportes y alertas</h2><div class="toolbar"><button class="secondary" data-report="sales">Ventas</button><button class="secondary" data-report="purchases">Compras</button><button class="secondary" data-report="inventory">Inventario</button><button class="danger" data-report="alerts">Alertas</button></div><div id="reportResult"></div></div>`;
  content.querySelectorAll("[data-report]").forEach(btn=>btn.addEventListener("click",async()=>{try{const data=await api(`/api/reports/${btn.dataset.report}`);$("#reportResult").innerHTML=`<pre style="overflow:auto">${escapeHtml(JSON.stringify(data,null,2))}</pre>`}catch(error){toast(error.message,true)}}));
}

(async function restoreSession() {
  if (!token) return;
  try { const result = await api("/api/auth/me"); currentUser = result.user; if(currentUser.role==="Cliente")throw new Error("Los clientes no tienen acceso al sistema administrativo"); $("#loginView").hidden=true; $("#appView").hidden=false; buildNavigation(); route(modulesByRole[currentUser.role].includes("dashboard") ? "dashboard" : "appointments"); }
  catch (_) { token=null; sessionStorage.removeItem("dm-token"); }
})();
