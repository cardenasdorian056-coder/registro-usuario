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
  if (!password) return;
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
  Administrador: ["dashboard","users","customers","categories","suppliers","products","purchases","sales","movements","appointments","reports","profile"],
  Empleado: ["dashboard","customers","categories","products","purchases","sales","movements","appointments","profile"],
  Enfermera: ["dashboard","sales","appointments","customers","profile"]
};
const labels = { dashboard:"Panel", users:"Usuarios", customers:"Clientes", categories:"Categorias", products:"Productos", suppliers:"Proveedores", purchases:"Compras", sales:"Ventas", movements:"Movimientos", appointments:"Citas", reports:"Reportes", profile:"Mi perfil" };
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
  const renderers = { dashboard:renderDashboard, users:renderUsers, customers:renderCustomers, categories:renderCategories, products:renderProducts, suppliers:renderSuppliers, purchases:renderPurchases, sales:renderSales, movements:renderMovements, appointments:renderAppointments, reports:renderReports, profile:renderProfile };
  content.classList.remove("module-enter");
  await (renderers[name] || renderDashboard)();
  void content.offsetWidth;
  content.classList.add("module-enter");
}

function table(headers, rows) { return `<div class="table-wrap"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join("")}</tr></thead><tbody>${rows || ""}</tbody></table></div>`; }
function salesChart(salesByDay) {
  if (!salesByDay.length) return '<div class="empty">Aún no hay ventas registradas para graficar.</div>';
  const height = 250, left = 58, right = 18, top = 18, bottom = 40;
  const width = Math.max(720, left + right + Math.max(salesByDay.length - 1, 1) * 50);
  const max = Math.max(...salesByDay.map(sale => sale.revenue), 1);
  const points = salesByDay.map((sale, index) => {
    const x = left + index * ((width - left - right) / Math.max(salesByDay.length - 1, 1));
    const y = top + (height - top - bottom) * (1 - sale.revenue / max);
    return { x, y, sale };
  });
  const polyline = points.map(point => `${point.x},${point.y}`).join(" ");
  const labels = points.map(point => `<text x="${point.x}" y="${height - 12}" text-anchor="middle">${escapeHtml(point.sale.date.slice(5))}</text>`).join("");
  const dots = points.map(point => `<circle cx="${point.x}" cy="${point.y}" r="5"><title>${escapeHtml(point.sale.date)}: $${Number(point.sale.revenue).toLocaleString("es-CO")}</title></circle>`).join("");
  return `<div class="chart-scroll"><svg class="sales-chart" style="width:${width}px;height:${height}px;max-width:none" viewBox="0 0 ${width} ${height}" role="img" aria-label="Ventas diarias"><line x1="${left}" y1="${top}" x2="${left}" y2="${height-bottom}"></line><line x1="${left}" y1="${height-bottom}" x2="${width-right}" y2="${height-bottom}"></line><polyline points="${polyline}"></polyline>${dots}${labels}<text x="8" y="${top+5}">$${Math.round(max).toLocaleString("es-CO")}</text><text x="8" y="${height-bottom}">$0</text></svg></div>`;
}
async function renderDashboard() {
  content.innerHTML = `<div class="stats">Cargando...</div>`;
  try {
    const [d, analytics] = await Promise.all([api("/api/dashboard"), api("/api/dashboard/analytics")]);
    const metrics = currentUser.role === "Administrador"
      ? [["Productos",d.totalProducts],["Disponibles",d.availableProducts],["Bajo inventario",d.lowStockProducts],["Proximos a vencer",d.expiringProducts],["Ventas",d.totalSales],["Compras",d.purchaseCount],["Citas pendientes",d.pendingAppointments]]
      : currentUser.role === "Empleado"
        ? [["Productos",d.totalProducts],["Disponibles",d.availableProducts],["Bajo inventario",d.lowStockProducts],["Ventas",d.totalSales],["Citas pendientes",d.pendingAppointments]]
        : [["Ventas",d.totalSales],["Citas pendientes",d.pendingAppointments]];
    const adminMetrics = currentUser.role === "Administrador" ? `
      <article class="stat"><span>Empleado con más ventas</span><strong>${analytics.topEmployee?escapeHtml(analytics.topEmployee.name):"Sin datos"}</strong><small>${analytics.topEmployee?`${analytics.topEmployee.salesCount} ventas`:"Aún no hay ventas"}</small></article>
      <article class="stat"><span>Cliente más frecuente</span><strong>${analytics.frequentCustomer?escapeHtml(analytics.frequentCustomer.name):"Sin datos"}</strong><small>${analytics.frequentCustomer?`${analytics.frequentCustomer.visits} compras`:"Aún no hay compras"}</small></article>` : "";
    content.innerHTML = `<div class="dashboard-heading"><h2>Panel de control</h2><div><button id="refreshDashboard" class="secondary">Actualizar</button><button id="dashboardLogoutBtn" class="danger">Cerrar sesión</button></div></div>
      <div class="stats">${metrics.map(([label,value])=>`<article class="stat"><span>${label}</span><strong>${value}</strong></article>`).join("")}</div>
      <section class="analytics-grid">
        <article class="panel chart-panel"><div class="panel-head"><h3>Ventas por dia</h3></div>${salesChart(analytics.salesByDay)}</article>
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
  panel.insertAdjacentHTML("beforeend", table(["Foto","Nombre","Cedula","Correo","Rol","Estado","Accion"], users.filter(u=>u.active).map(u=>`<tr class="user-row" data-id="${escapeHtml(u.id)}" title="Selecciona para ver los datos del usuario"><td>${u.photo?`<img class="avatar" src="${escapeHtml(u.photo)}" alt="Foto de ${escapeHtml(u.name)}">`:"—"}</td><td>${escapeHtml(u.name)}</td><td>${escapeHtml(u.cedula||"")}</td><td>${escapeHtml(u.email)}</td><td>${escapeHtml(u.role)}</td><td><span class="badge ${u.active?"success":"danger"}">${u.active?"Activo":"Inactivo"}</span></td><td><button type="button" class="secondary view-user" data-id="${escapeHtml(u.id)}" aria-label="Ver datos de ${escapeHtml(u.name)}">Ver</button> <button class="icon-btn edit-user" data-id="${escapeHtml(u.id)}" aria-label="Editar ${escapeHtml(u.name)}" title="Editar">✎</button> <button class="icon-btn danger delete-user" data-id="${escapeHtml(u.id)}" aria-label="Eliminar ${escapeHtml(u.name)}" title="Eliminar">🗑</button></td></tr>`).join("")));
  const showUserDetails = user => {
    const photo = user.photo
      ? `<img class="user-detail-photo" src="${escapeHtml(user.photo)}" alt="Foto de perfil de ${escapeHtml(user.name)}">`
      : '<div class="user-detail-placeholder" aria-label="Sin foto de perfil">Sin foto</div>';
    openModal("Perfil del usuario",`<section class="user-detail-layout">${photo}<div class="user-detail-info"><p><strong>Nombre:</strong> ${escapeHtml(user.name||"-")}</p><p><strong>Cedula:</strong> ${escapeHtml(user.cedula||"No registrada")}</p><p><strong>Correo:</strong> ${escapeHtml(user.email||"No registrado")}</p><p><strong>Telefono:</strong> ${escapeHtml(user.phone||"No registrado")}</p><p><strong>Rol:</strong> ${escapeHtml(user.role||"-")}</p><p><strong>Estado:</strong> ${user.active?"Activo":"Inactivo"}</p><p><strong>ID:</strong> ${escapeHtml(user.id||"-")}</p></div></section>`);
  };
  panel.querySelectorAll(".user-row").forEach(row=>row.addEventListener("click",event=>{
    if(event.target.closest("button"))return;
    const user=users.find(item=>item.id===row.dataset.id);
    if(user)showUserDetails(user);
  }));
  panel.querySelectorAll(".view-user").forEach(button=>button.addEventListener("click",()=>{
    const user=users.find(item=>item.id===button.dataset.id);
    if(user)showUserDetails(user);
  }));
  const userForm = (user = {}) => `<form id="userForm" class="form-grid">
    <label>Nombre<input name="name" required value="${escapeHtml(user.name || "")}"></label>
    <label>Numero de cedula<input name="cedula" required inputmode="numeric" value="${escapeHtml(user.cedula || "")}"></label>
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
    openModal("Editar mi perfil", `<form id="profileForm" class="form-grid"><label>Nombre<input name="name" required value="${escapeHtml(user.name)}"></label><label>Numero de cedula<input name="cedula" required inputmode="numeric" value="${escapeHtml(user.cedula||"")}"></label><label>Correo<input name="email" type="email" required value="${escapeHtml(user.email)}"></label><label class="full">Foto (JPG, PNG o WebP; maximo 1 MB)<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label><button class="primary full">Guardar cambios</button></form>`);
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
async function renderCustomers(){
  const customers=await api("/api/customers");
  const canManage=["Administrador","Empleado"].includes(currentUser.role);
  content.innerHTML=`<div class="panel"><div class="panel-head"><h2>Clientes</h2>${canManage?'<button class="primary" style="width:auto" id="newCustomer">Nuevo cliente</button>':""}</div>${table(["Cedula","Nombre","Correo","Telefono","Estado",...(canManage?["Accion"]:[])],customers.map(customer=>`<tr><td>${escapeHtml(customer.document||customer.cedula||"")}</td><td>${escapeHtml(customer.name)}</td><td>${escapeHtml(customer.email||"-")}</td><td>${escapeHtml(customer.phone||"-")}</td><td>${customer.active?"Activo":"Inactivo"}${canManage?`</td><td><button class="icon-btn customer-edit" data-id="${escapeHtml(customer.id)}" aria-label="Editar cliente">Editar</button> <button class="icon-btn danger customer-delete" data-id="${escapeHtml(customer.id)}" aria-label="Desactivar cliente">Desactivar</button>`:""}</td></tr>`).join("")||`<tr><td colspan="${canManage?6:5}" class="empty">No hay clientes registrados</td></tr>`)}</div>`;
  if(!canManage)return;
  const showForm=(customer=null,editPassword)=>{
    openModal(customer?"Editar cliente":"Nuevo cliente",`<form id="customerForm" class="form-grid"><label>Numero de cedula<input name="document" required inputmode="numeric" autocomplete="off" value="${escapeHtml(customer?.document||customer?.cedula||"")}"></label><label>Nombre completo<input name="name" required value="${escapeHtml(customer?.name||"")}"></label><label>Telefono<input name="phone" required value="${escapeHtml(customer?.phone||"")}"></label><label>Correo<input name="email" type="email" value="${escapeHtml(customer?.email||"")}"></label><label>Estado<select name="active"><option value="true" ${customer?.active!==false?"selected":""}>Activo</option><option value="false" ${customer?.active===false?"selected":""}>Inactivo</option></select></label><button class="primary full">${customer?"Guardar cambios":"Registrar cliente"}</button></form>`);
    $("#modalBody").addEventListener("submit",async event=>{if(event.target.id!=="customerForm")return;event.preventDefault();try{const data=Object.fromEntries(new FormData(event.target));data.cedula=data.document;data.active=data.active==="true";await api(customer?`/api/customers/${encodeURIComponent(customer.id)}`:"/api/customers",{method:customer?"PUT":"POST",body:JSON.stringify(data),editPassword});closeModal();toast(customer?"Cliente actualizado":"Cliente registrado");await renderCustomers()}catch(error){toast(error.message,true)}});
  };
  $("#newCustomer").addEventListener("click",()=>showForm());
  content.querySelectorAll(".customer-edit").forEach(button=>button.addEventListener("click",async()=>{const customer=customers.find(row=>row.id===button.dataset.id);const password=await requestEditPassword(`editar a ${customer.name}`);if(password)showForm(customer,password)}));
  content.querySelectorAll(".customer-delete").forEach(button=>button.addEventListener("click",()=>deleteRecord("/api/customers",button.dataset.id,"este cliente",renderCustomers)));
}
async function renderSuppliers(){await simpleCollection("/api/suppliers","Proveedores","supplier");}
async function simpleCollection(path,title,type) {
  const rows=await api(path);
  const canManage=currentUser.role==="Administrador"||(path==="/api/customers"&&currentUser.role==="Empleado");
  const isSupplier=path==="/api/suppliers", visibleRows=rows.filter(row=>row.active);
  const columns=isSupplier?["Nombre","NIT","Laboratorio","Direccion","Correo","Telefono","Estado",...(canManage?["Accion"]:[])]:["Nombre","Correo","Telefono","Estado",...(canManage?["Accion"]:[])];
  content.innerHTML=`<div class="panel"><div class="panel-head"><h2>${title}</h2>${canManage?'<button class="primary" style="width:auto" id="newSimple">Nuevo</button>':""}</div>${table(columns,visibleRows.map(r=>`<tr><td>${escapeHtml(r.name)}</td>${isSupplier?`<td>${escapeHtml(r.nit||"-")}</td><td>${escapeHtml(r.laboratory||"-")}</td><td>${escapeHtml(r.address||"-")}</td>`:""}<td>${escapeHtml(r.email||"-")}</td><td>${escapeHtml(r.phone||"-")}</td><td>${r.active?"Activo":"Inactivo"}${canManage?`</td><td><button class="icon-btn edit-simple" data-id="${escapeHtml(r.id)}" aria-label="Editar ${escapeHtml(r.name)}" title="Editar">Editar</button> <button class="icon-btn danger delete-simple" data-id="${escapeHtml(r.id)}" aria-label="Eliminar ${escapeHtml(r.name)}" title="Eliminar">Eliminar</button>`:""}</td></tr>`).join("")||`<tr><td colspan="${columns.length}" class="empty">No hay registros activos</td></tr>`)}</div>`;
  const showForm = (row, editPassword) => {
    openModal(`${row?"Editar":"Nuevo"} ${type}`,`<form id="simpleForm" class="form-grid"><label>Nombre<input name="name" required value="${escapeHtml(row?.name||"")}"></label>${isSupplier?`<label>NIT<input name="nit" required value="${escapeHtml(row?.nit||"")}"></label><label>Laboratorio<input name="laboratory" value="${escapeHtml(row?.laboratory||"")}"></label><label class="full">Direccion<input name="address" value="${escapeHtml(row?.address||"")}"></label>`:""}<label>Correo<input name="email" type="email" value="${escapeHtml(row?.email||"")}"></label><label>Telefono<input name="phone" value="${escapeHtml(row?.phone||"")}"></label><label>Estado<select name="active"><option value="true" ${row?.active!==false?"selected":""}>Activo</option><option value="false" ${row?.active===false?"selected":""}>Inactivo</option></select></label><button class="primary full">${row?"Guardar cambios":"Crear"}</button></form>`);
    $("#modalBody").addEventListener("submit",async e=>{if(e.target.id!=="simpleForm")return;e.preventDefault();try{const data=Object.fromEntries(new FormData(e.target));data.active=data.active==="true";await api(row?`${path}/${encodeURIComponent(row.id)}`:path,{method:row?"PUT":"POST",body:JSON.stringify(data),editPassword});closeModal();toast(row?`${title} actualizado`:`${title} creado`);await simpleCollection(path,title,type)}catch(error){toast(error.message,true)}});
  };
  if(canManage){
    $("#newSimple").addEventListener("click",()=>showForm());
    content.querySelectorAll(".edit-simple").forEach(button=>button.addEventListener("click",async()=>{const row=rows.find(item=>item.id===button.dataset.id);const password=await requestEditPassword(`editar ${row.name}`);if(password)showForm(row,password)}));
    content.querySelectorAll(".delete-simple").forEach(button=>button.addEventListener("click",()=>deleteRecord(path,button.dataset.id,`este registro de ${type}`,()=>simpleCollection(path,title,type))));
  }
}
async function renderCategories(){
  const categories=await api("/api/categories"),isAdmin=currentUser.role==="Administrador";
  content.innerHTML=`<div class="panel"><div class="panel-head"><h2>Categorias</h2>${isAdmin?'<button class="primary" style="width:auto" id="newCategory">Nueva categoria</button>':""}</div>${table(["Codigo","Nombre",...(isAdmin?["Accion"]:[])],categories.map(category=>`<tr><td>${escapeHtml(category.code)}</td><td>${escapeHtml(category.name)}</td>${isAdmin?`<td><button class="icon-btn edit-category" data-name="${escapeHtml(category.name)}">Editar</button> <button class="icon-btn danger delete-category" data-name="${escapeHtml(category.name)}">Eliminar</button></td>`:""}</tr>`).join("")||`<tr><td colspan="${isAdmin?3:2}" class="empty">Sin categorias</td></tr>`)}</div>`;
  if(!isAdmin)return;
  const categoryForm=(category=null)=>`<form id="categoryForm" class="form-grid"><label>Codigo de categoria<input name="code" required value="${escapeHtml(category?.code||"")}"></label><label>Nombre<input name="name" required value="${escapeHtml(category?.name||"")}"></label><button class="primary full">${category?"Guardar cambios":"Crear categoria"}</button></form>`;
  $("#newCategory").addEventListener("click",()=>{openModal("Nueva categoria",categoryForm());const form=$("#modalBody").querySelector("#categoryForm");form.addEventListener("submit",async event=>{event.preventDefault();try{await api("/api/categories",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(form)))});closeModal();toast("Categoria creada");await renderCategories()}catch(error){toast(error.message,true)}})});
  content.querySelectorAll(".edit-category").forEach(button=>button.addEventListener("click",async()=>{const category=categories.find(item=>item.name===button.dataset.name),password=await requestEditPassword(`editar la categoria ${category.name}`);if(!password)return;openModal("Editar categoria",categoryForm(category));const form=$("#modalBody").querySelector("#categoryForm");form.addEventListener("submit",async event=>{event.preventDefault();try{await api(`/api/categories/${encodeURIComponent(category.name)}`,{method:"PUT",body:JSON.stringify(Object.fromEntries(new FormData(form))),editPassword:password});closeModal();toast("Categoria actualizada");await renderCategories()}catch(error){toast(error.message,true)}})}));
  content.querySelectorAll(".delete-category").forEach(button=>button.addEventListener("click",()=>deleteRecord("/api/categories",button.dataset.name,`la categoria ${button.dataset.name}`,renderCategories)));
}
async function renderProducts(){
  const [products,categories,suppliers]=await Promise.all([api("/api/products"),api("/api/categories"),api("/api/suppliers").catch(()=>[])]);
  const canManage=currentUser.role==="Administrador";
  content.innerHTML=`<div class="panel"><div class="panel-head"><h2>Productos</h2><div class="toolbar"><input id="productSearch" placeholder="Buscar"><select id="categoryFilter"><option value="">Todas las categorias</option>${categories.map(c=>`<option>${escapeHtml(c.name)}</option>`).join("")}</select></div>${canManage?'<button class="primary" style="width:auto" id="newProduct">Nuevo producto</button>':""}</div><div id="productTable"></div></div>`;
  const draw=()=>{const search=$("#productSearch").value.toLowerCase(),category=$("#categoryFilter").value;const filtered=products.filter(p=>p.active&&(!search||JSON.stringify(p).toLowerCase().includes(search))&&(!category||p.category===category));$("#productTable").innerHTML=table(["Codigo","Nombre","Categoria","Precio venta","Existencia","Estado",...(canManage?["Accion"]:[])],filtered.map(p=>`<tr><td>${escapeHtml(p.code)}</td><td>${escapeHtml(p.name)}</td><td>${escapeHtml(p.category)}</td><td>$${Number(p.salePrice).toLocaleString("es-CO")}</td><td>${p.quantity}${p.quantity<=p.minStock?' <span class="badge danger">Bajo</span>':''}</td><td>${p.active?"Activo":"Inactivo"}${canManage?`</td><td><button class="icon-btn edit-product" data-id="${escapeHtml(p.id)}" aria-label="Editar ${escapeHtml(p.name)}" title="Editar">✎</button> <button class="icon-btn danger delete-product" data-id="${escapeHtml(p.id)}" aria-label="Eliminar ${escapeHtml(p.name)}" title="Eliminar">🗑</button>`:""}</td></tr>`).join("")||`<tr><td colspan="${canManage?7:6}" class="empty">No hay resultados</td></tr>`);if(canManage){
    $("#productTable").querySelectorAll(".edit-product").forEach(button=>button.addEventListener("click",async()=>{const product=products.find(item=>item.id===button.dataset.id);const password=await requestEditPassword(`editar ${product.name}`);if(password)showProductForm(product,password)}));
    $("#productTable").querySelectorAll(".delete-product").forEach(button=>button.addEventListener("click",()=>deleteRecord("/api/products",button.dataset.id,"este producto",renderProducts)));
  }};draw();
  $("#productSearch").addEventListener("input",draw);$("#categoryFilter").addEventListener("change",draw);
  const showProductForm=(product,editPassword)=>{openModal(product?"Editar producto":"Nuevo producto",`<form id="productForm" class="form-grid"><label class="full">Codigo de producto<input name="code" required autocomplete="off" value="${escapeHtml(product?.code||"")}"></label><label>Nombre<input name="name" required value="${escapeHtml(product?.name||"")}"></label><label>Descripcion<textarea name="description">${escapeHtml(product?.description||"")}</textarea></label><label>Categoria<select name="category">${categories.map(c=>`<option ${product?.category===c.name?"selected":""}>${escapeHtml(c.name)}</option>`).join("")}</select></label><label>Codigo de categoria<input name="categoryCode" readonly value="${escapeHtml(product?.categoryCode||"")}"></label><label>Proveedor<select name="supplierId"><option value="">Sin proveedor</option>${suppliers.map(s=>`<option value="${s.id}" ${product?.supplierId===s.id?"selected":""}>${escapeHtml(s.name)}</option>`).join("")}</select></label><label>Peso neto<input name="netWeight" value="${escapeHtml(product?.netWeight||"")}"></label><label>Precio compra<input name="purchasePrice" type="number" min="0" required value="${product?.purchasePrice??""}"></label><label>Precio venta<input name="salePrice" type="number" min="0" required value="${product?.salePrice??""}"></label><label>Cantidad<input name="quantity" type="number" min="0" required value="${product?.quantity??""}"></label><label>Stock minimo<input name="minStock" type="number" min="0" required value="${product?.minStock??""}"></label><label>Estado<select name="active"><option value="true" ${product?.active!==false?"selected":""}>Activo</option><option value="false" ${product?.active===false?"selected":""}>Inactivo</option></select></label><label>Fecha ingreso<input name="entryDate" type="date" value="${escapeHtml(product?.entryDate||"")}"></label><label class="full">Vencimiento<input name="expirationDate" type="date" value="${escapeHtml(product?.expirationDate||"")}"></label><button class="primary full" type="submit">${product?"Guardar cambios":"Crear"}</button></form>`);
    const form=$("#modalBody").querySelector("#productForm"), notice=document.createElement("div");notice.className="full muted";notice.setAttribute("aria-live","polite");form.querySelector("button[type=submit]").before(notice);let matchedProduct=null;
    const fillExisting=found=>{matchedProduct=found||null;if(!found){for(const key of ["name","description","netWeight","purchasePrice","salePrice","minStock","entryDate","expirationDate","categoryCode"])form.elements[key].value="";form.elements.category.selectedIndex=0;form.elements.supplierId.value="";form.elements.active.value="true";notice.textContent="";form.querySelector("button[type=submit]").textContent="Crear";return}for(const [key,value] of Object.entries({name:found.name,description:found.description||"",category:found.category,categoryCode:found.categoryCode||"",supplierId:found.supplierId||"",netWeight:found.netWeight||"",purchasePrice:found.purchasePrice,salePrice:found.salePrice,minStock:found.minStock,active:String(found.active),entryDate:found.entryDate||"",expirationDate:found.expirationDate||""}))if(form.elements[key])form.elements[key].value=value;notice.textContent=`Producto existente: ${found.name} (${found.category}). Ingresa la cantidad que se agregara a las existencias actuales (${found.quantity}).`;form.querySelector("button[type=submit]").textContent="Agregar existencias"};
    const fillCategoryCode=()=>{const selected=categories.find(item=>item.name===form.elements.category.value);form.elements.categoryCode.value=selected?.code||""};
    form.elements.category.addEventListener("change",fillCategoryCode);fillCategoryCode();
    if(!product){let lookupTimer,lookupSequence=0;form.elements.code.addEventListener("input",()=>{const value=form.elements.code.value.trim().toLocaleUpperCase("es-CO"),sequence=++lookupSequence;clearTimeout(lookupTimer);const local=products.find(item=>String(item.code||"").trim().toLocaleUpperCase("es-CO")==value);if(local)fillExisting(local);else fillExisting(null);if(!value)return;notice.textContent=local?"Verificando codigo en la base de datos...":"Buscando codigo de producto...";lookupTimer=setTimeout(async()=>{try{const latest=await api("/api/products");if(sequence!==lookupSequence)return;products.splice(0,products.length,...latest);const found=latest.find(item=>String(item.code||"").trim().toLocaleUpperCase("es-CO")==value);fillExisting(found);if(!found)notice.textContent="Codigo disponible para un producto nuevo."}catch(error){if(sequence===lookupSequence)notice.textContent="No fue posible consultar el catalogo.";toast(error.message,true)}},250)});}
    form.addEventListener("submit",async e=>{e.preventDefault();try{if(matchedProduct){await api(`/api/products/${encodeURIComponent(matchedProduct.id)}/restock`,{method:"POST",body:JSON.stringify({quantity:Number(form.elements.quantity.value)})});closeModal();toast("Existencias agregadas")}else{const data=Object.fromEntries(new FormData(e.target));data.active=data.active==="true";for(const key of ["purchasePrice","salePrice","quantity","minStock"])data[key]=Number(data[key]);await api(product?`/api/products/${encodeURIComponent(product.id)}`:"/api/products",{method:product?"PUT":"POST",body:JSON.stringify(data),editPassword});closeModal();toast(product?"Producto actualizado":"Producto creado")}await renderProducts()}catch(error){toast(error.message,true)}});
  };
  if(canManage) $("#newProduct").addEventListener("click",()=>showProductForm(null));
}

function cartFields(products, purchase=false, categories=[]) {
  const newProductFields=purchase?`<div class="full purchase-new-product" hidden><div class="form-grid"><p class="full muted">No encontramos este codigo. Completa los datos para registrar el producto junto con la compra.</p><label class="full">Nombre del producto<input name="draftName"></label><label>Categoria<select name="draftCategory"><option value="">Selecciona una categoria</option>${categories.map(category=>`<option value="${escapeHtml(category.name)}">${escapeHtml(category.name)}</option>`).join("")}</select></label><label>Precio de compra<input name="draftPurchasePrice" type="number" min="0" step="0.01"></label><label>Precio de venta<input name="draftSalePrice" type="number" min="0" step="0.01"></label><label>Stock minimo<input name="draftMinStock" type="number" min="0" value="0"></label><label>Peso neto<input name="draftNetWeight"></label><label>Fecha de ingreso<input name="draftEntryDate" type="date"></label><label>Vencimiento<input name="draftExpirationDate" type="date"></label><label class="full">Descripcion<textarea name="draftDescription"></textarea></label></div></div>`:"";
  return `<div class="full"><div class="toolbar"><input class="cart-code" placeholder="Codigo del producto" autocomplete="off"><button type="button" class="secondary cart-add">Agregar producto</button></div><div class="cart-selection muted" aria-live="polite">Escribe o escanea el codigo para buscar el producto.</div></div>${newProductFields}<label>Cantidad<input class="cart-quantity" type="number" min="1" value="1" required></label><div class="full"><button type="button" class="secondary cart-add">+ Anadir otro producto</button><div class="table-wrap cart-table-wrap" style="margin-top:12px"><table><thead><tr><th>Producto</th><th>Categoria</th><th>Cantidad</th><th>Precio unitario</th><th>Subtotal</th><th></th></tr></thead><tbody class="cart-rows"><tr><td colspan="6" class="empty">Aun no hay productos agregados</td></tr></tbody></table></div></div>`;
}
function bindCart(form, products, purchase=false) {
  const cart=[];
  const code=form.querySelector(".cart-code"), quantity=form.querySelector(".cart-quantity"), rows=form.querySelector(".cart-rows"), selection=form.querySelector(".cart-selection");
  const newProductFields=purchase?form.querySelector(".purchase-new-product"):null;
  const catalogPath=purchase?"/api/purchases/products":"/api/products";
  const normalizeCode=value=>String(value??"").normalize("NFKC").trim().toLocaleUpperCase("es-CO");
  const findProduct=(value,list=products)=>{const codeValue=normalizeCode(value);return codeValue?list.find(product=>normalizeCode(product.code)===codeValue||normalizeCode(product.barcode)===codeValue):null};
  const resetDraft=()=>{if(!newProductFields)return;newProductFields.querySelectorAll("input,select,textarea").forEach(field=>{field.value=field.name==="draftMinStock"?"0":""})};
  const render=()=>{rows.innerHTML=cart.length?cart.map((item,index)=>`<tr><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.category)}</td><td><input class="cart-line-qty" data-index="${index}" type="number" min="1" value="${item.quantity}" style="width:90px"></td><td>$${Number(purchase?item.purchasePrice:item.salePrice).toLocaleString("es-CO")}</td><td>$${(Number(purchase?item.purchasePrice:item.salePrice)*item.quantity).toLocaleString("es-CO")}</td><td><button type="button" class="icon-btn danger cart-remove" data-index="${index}" aria-label="Quitar producto">×</button></td></tr>`).join(""):`<tr><td colspan="6" class="empty">Aun no hay productos agregados</td></tr>`;
    rows.querySelectorAll(".cart-line-qty").forEach(input=>input.addEventListener("change",()=>{cart[Number(input.dataset.index)].quantity=Math.max(1,Number(input.value)||1);render()}));
    rows.querySelectorAll(".cart-remove").forEach(button=>button.addEventListener("click",()=>{cart.splice(Number(button.dataset.index),1);render()}));
  };
  let lookupTimer,lookupSequence=0,lastCode="";
  const lookupCode=()=>{
    const value=code.value.trim(),sequence=++lookupSequence;
    clearTimeout(lookupTimer);
    if(value!==lastCode){lastCode=value;if(newProductFields){newProductFields.hidden=true;resetDraft()}}
    if(!value){selection.textContent="Escribe o escanea el codigo para buscar el producto.";selection.classList.remove("danger");return}
    const cached=findProduct(value);
    selection.textContent=cached?`Verificando ${cached.name}...`:"Buscando codigo en el catalogo...";
    selection.classList.remove("danger");
    lookupTimer=setTimeout(async()=>{
      try{
        const latest=await api(`${catalogPath}?search=${encodeURIComponent(value)}`);
        if(sequence!==lookupSequence)return;
        const product=findProduct(value,latest);
        if(product){
          const index=products.findIndex(item=>item.id===product.id);
          if(index<0)products.push(product);else products[index]=product;
          selection.textContent=product.active?`Producto encontrado: ${product.name} · ${product.category}`:`${product.name} esta inactivo y no se puede comprar.`;
          selection.classList.toggle("danger",!product.active);
          if(newProductFields)newProductFields.hidden=true;
        }else if(purchase){
          selection.textContent="Codigo no registrado. Ingresa los datos del producto para incluirlo en esta compra.";
          if(newProductFields)newProductFields.hidden=false;
        }else{
          selection.textContent="Codigo no encontrado. Verifica el codigo del producto.";
          selection.classList.add("danger");
        }
      }catch(error){
        if(sequence!==lookupSequence)return;
        selection.textContent="No fue posible verificar el codigo.";
        selection.classList.add("danger");
        toast(error.message,true);
      }
    },250);
  };
  const addFromCode=async()=>{
    try{
      const value=code.value.trim();
      if(!value)throw new Error("Escribe o escanea el codigo del producto");
      const latest=await api(`${catalogPath}?search=${encodeURIComponent(value)}`);
      const product=findProduct(value,latest);
      let item;
      if(product){
        if(!product.active)throw new Error("El producto esta inactivo y no se puede agregar a la compra");
        const index=products.findIndex(row=>row.id===product.id);
        if(index<0)products.push(product);else products[index]=product;
        item={...product};
      }else if(purchase){
        if(!newProductFields)throw new Error("No encontramos ese codigo en el catalogo");
        const existingDraft=cart.find(row=>normalizeCode(row.code)===normalizeCode(value)&&row.newProduct);
        if(existingDraft){
          item=existingDraft;
        }else{
          newProductFields.hidden=false;
          const draft={
          code:value,
          name:form.elements.draftName.value.trim(),
          category:form.elements.draftCategory.value,
          purchasePrice:form.elements.draftPurchasePrice.value,
          salePrice:form.elements.draftSalePrice.value,
          minStock:form.elements.draftMinStock.value,
          description:form.elements.draftDescription.value.trim(),
          netWeight:form.elements.draftNetWeight.value.trim(),
          entryDate:form.elements.draftEntryDate.value,
          expirationDate:form.elements.draftExpirationDate.value
          };
          if(!draft.name)throw new Error("Ingresa el nombre del producto");
          if(!draft.category)throw new Error("Selecciona la categoria del producto");
          if(draft.purchasePrice===""||!Number.isFinite(Number(draft.purchasePrice))||Number(draft.purchasePrice)<0)throw new Error("Ingresa un precio de compra valido");
          if(draft.salePrice===""||!Number.isFinite(Number(draft.salePrice))||Number(draft.salePrice)<0)throw new Error("Ingresa un precio de venta valido");
          if(draft.minStock===""||!Number.isInteger(Number(draft.minStock))||Number(draft.minStock)<0)throw new Error("Ingresa un stock minimo valido");
          item={...draft,purchasePrice:Number(draft.purchasePrice),salePrice:Number(draft.salePrice),minStock:Number(draft.minStock),id:`draft-${normalizeCode(value)}`,active:true,newProduct:draft};
        }
      }else{
        throw new Error("No encontramos ese codigo en el catalogo");
      }
      const amount=Number(quantity.value);
      if(!Number.isInteger(amount)||amount<1)throw new Error("La cantidad debe ser un entero mayor que cero");
      const existing=cart.find(row=>row.id===item.id||normalizeCode(row.code)===normalizeCode(item.code));
      if(existing)existing.quantity+=amount;else cart.push({...item,quantity:amount});
      selection.textContent=`Producto agregado: ${item.name} · ${item.category}`;
      selection.classList.remove("danger");
      lookupSequence++;clearTimeout(lookupTimer);lastCode="";code.value="";quantity.value="1";
      if(newProductFields){newProductFields.hidden=true;resetDraft()}
      render();code.focus();
    }catch(error){toast(error.message,true)}
  };
  form.querySelectorAll(".cart-add").forEach(button=>button.addEventListener("click",addFromCode));
  code.addEventListener("input",lookupCode);
  code.addEventListener("keydown",event=>{if(event.key!=="Enter")return;event.preventDefault();addFromCode()});
  return ()=>cart.map(({id,quantity,newProduct})=>newProduct?({quantity,newProduct}):({productId:id,quantity}));
}
function invoiceMarkup(sale) {
  const date=new Date(sale.date).toLocaleString("es-CO",{dateStyle:"long",timeStyle:"short"});
  return `<article class="invoice"><header><div><h1>Drogueria Don Marcos</h1><p>Factura de venta · ${escapeHtml(sale.id)}</p></div><strong>${escapeHtml(date)}</strong></header><section class="invoice-customer"><p><b>Cliente:</b> ${escapeHtml(sale.customerName)}</p><p><b>Cedula:</b> ${escapeHtml(sale.customerCedula)}</p><p><b>Empleado:</b> ${escapeHtml(sale.responsibleName)}</p></section>${table(["Producto","Cantidad","Precio unitario","Subtotal"],sale.items.map(item=>`<tr><td>${escapeHtml(item.name)}</td><td>${item.quantity}</td><td>$${Number(item.unitPrice).toLocaleString("es-CO")}</td><td>$${Number(item.subtotal).toLocaleString("es-CO")}</td></tr>`).join(""))}<h2 class="invoice-total">Total: $${Number(sale.total).toLocaleString("es-CO")}</h2><button type="button" class="primary invoice-print">Imprimir factura</button></article>`;
}
function showInvoice(sale) {
  openModal("Factura de venta",invoiceMarkup(sale));
  $("#modalBody").querySelector(".invoice-print").addEventListener("click",()=>{const popup=window.open("","_blank","width=800,height=700");if(!popup){toast("Permite ventanas emergentes para imprimir la factura",true);return}popup.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Factura ${escapeHtml(sale.id)}</title><style>body{font:15px Arial,sans-serif;color:#222;padding:28px;max-width:850px;margin:auto}header{display:flex;justify-content:space-between;border-bottom:2px solid #c62828;padding-bottom:12px}.invoice-customer{margin:22px 0}table{width:100%;border-collapse:collapse}th,td{padding:10px;border-bottom:1px solid #ddd;text-align:left}.invoice-total{text-align:right;margin-top:25px}.print-note{color:#666}@media print{button{display:none}}</style></head><body>${invoiceMarkup(sale).replace(/<button[^>]*class="primary invoice-print"[^>]*>.*?<\/button>/,"<p class=\"print-note\">Gracias por su compra</p>")}</body></html>`);popup.document.close();popup.focus();popup.print()});
}
async function renderPurchases(){
  const [purchases,suppliers,products,categories]=await Promise.all([api("/api/purchases"),api("/api/suppliers"),api("/api/purchases/products"),api("/api/categories")]);
  const supplierNames=new Map(suppliers.map(supplier=>[supplier.id,supplier.name]));
  content.innerHTML=`<div class="panel"><div class="panel-head"><h2>Compras</h2><button class="primary" style="width:auto" id="newPurchase">Registrar compra</button></div>${table(["Fecha","Proveedor","Total","Productos","Accion"],purchases.map(p=>`<tr><td>${new Date(p.date).toLocaleString("es-CO")}</td><td>${escapeHtml(supplierNames.get(p.supplierId)||p.supplierName||p.supplierId)}</td><td>$${Number(p.total).toLocaleString("es-CO")}</td><td>${p.items.length}</td><td><button type="button" class="secondary view-purchase" data-id="${escapeHtml(p.id)}">Ver compra</button></td></tr>`).join("")||`<tr><td colspan="5" class="empty">Sin compras registradas</td></tr>`)}</div>`;
  content.querySelectorAll(".view-purchase").forEach(button=>button.addEventListener("click",async()=>{
    try {
      const purchase=await api(`/api/purchases/${encodeURIComponent(button.dataset.id)}`);
      const supplier=suppliers.find(item=>item.id===purchase.supplierId);
      const purchaseDate=new Date(purchase.date);
      const date=Number.isFinite(purchaseDate.getTime())?purchaseDate.toLocaleDateString("es-CO"):"-";
      const time=Number.isFinite(purchaseDate.getTime())?purchaseDate.toLocaleTimeString("es-CO",{hour:"2-digit",minute:"2-digit"}):"-";
      const supplierDetails=[
        ["Proveedor",supplier?.name||purchase.supplierName||"-"],
        ["NIT",supplier?.nit||"-"],
        ["Laboratorio",supplier?.laboratory||"-"],
        ["Fecha",date],
        ["Hora",time]
      ].map(([label,value])=>`<p><strong>${label}:</strong> ${escapeHtml(value)}</p>`).join("");
      const items=(purchase.items||[]).map(item=>{
        const product=products.find(row=>row.id===item.productId);
        return `<tr><td>${escapeHtml(product?.code||"-")}</td><td>${escapeHtml(item.name||product?.name||"-")}</td><td>${Number(item.quantity)||0}</td><td>$${Number(item.unitPrice||0).toLocaleString("es-CO")}</td><td>$${Number(item.subtotal||0).toLocaleString("es-CO")}</td></tr>`;
      }).join("");
      openModal("Detalle de compra",`<section class="form-grid">${supplierDetails}</section>${table(["Codigo producto","Nombre producto","Cantidad","Precio de compra","Subtotal"],items||'<tr><td colspan="5" class="empty">Sin productos registrados</td></tr>')}<h3 class="invoice-total">Total: $${Number(purchase.total||0).toLocaleString("es-CO")}</h3>`);
    } catch(error) { toast(error.message,true); }
  }));
  $("#newPurchase").addEventListener("click",()=>{openModal("Registrar compra",`<form id="purchaseForm" class="form-grid"><label class="full">Proveedor<select name="supplierId" required>${suppliers.filter(s=>s.active).map(s=>`<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join("")}</select></label>${cartFields(products,true,categories)}<label class="full">Motivo<input name="reason" value="Compra registrada"></label><button class="primary full">Confirmar compra</button></form>`);const form=$("#modalBody").querySelector("#purchaseForm");const getItems=bindCart(form,products,true);form.addEventListener("submit",async event=>{event.preventDefault();try{const items=getItems();if(!items.length)throw new Error("Agrega al menos un producto");await api("/api/purchases",{method:"POST",body:JSON.stringify({supplierId:form.elements.supplierId.value,reason:form.elements.reason.value,items})});closeModal();toast("Compra registrada");await renderPurchases()}catch(error){toast(error.message,true)}})});
}
async function renderSales(){
  const [sales,products,customers]=await Promise.all([api("/api/sales"),api("/api/products"),api("/api/customers")]);
  content.innerHTML=`<div class="panel"><div class="panel-head"><h2>Ventas</h2><button class="primary" style="width:auto" id="newSale">Registrar venta</button></div>${table(["Fecha","Cedula cliente","Empleado","Total","Factura"],sales.map(s=>`<tr><td>${new Date(s.date).toLocaleString("es-CO")}</td><td>${escapeHtml(s.customerCedula||"")}</td><td>${escapeHtml(s.responsibleName||"")}</td><td>$${Number(s.total).toLocaleString("es-CO")}</td><td><button type="button" class="secondary reprint-invoice" data-id="${escapeHtml(s.id)}">Ver factura</button></td></tr>`).join("")||`<tr><td colspan="5" class="empty">Sin ventas registradas</td></tr>`)}</div>`;
  content.querySelectorAll(".reprint-invoice").forEach(button=>button.addEventListener("click",()=>showInvoice(sales.find(s=>s.id===button.dataset.id))));
  $("#newSale").addEventListener("click",()=>{
    openModal("Registrar venta",`<form id="saleForm" class="form-grid"><label class="full">Cedula del cliente<input name="customerCedula" required inputmode="numeric" autocomplete="off" placeholder="Escribe o escanea la cedula"></label><div id="customerFields" class="form-grid full" hidden><label>Nombre completo<input name="customerName"></label><label>Telefono<input name="customerPhone"></label><label>Correo<input name="customerEmail" type="email"></label></div><div id="customerMatch" class="full muted" aria-live="polite"></div>${cartFields(products)}<button class="primary full">Registrar venta y generar factura</button></form>`);
    const form=$("#modalBody").querySelector("#saleForm"), cedula=form.elements.customerCedula, details=form.querySelector("#customerFields"), match=form.querySelector("#customerMatch"), getItems=bindCart(form,products);
    let selectedCustomer=null,inactiveCustomer=null;
    cedula.addEventListener("input",()=>{const value=cedula.value.trim(),matchByDocument=customers.find(customer=>String(customer.document||customer.cedula).trim()===value);selectedCustomer=matchByDocument?.active?matchByDocument:null;inactiveCustomer=matchByDocument&&!matchByDocument.active?matchByDocument:null;const fields=[form.elements.customerName,form.elements.customerPhone,form.elements.customerEmail];if(selectedCustomer){form.elements.customerName.value=selectedCustomer.name;form.elements.customerPhone.value=selectedCustomer.phone||"";form.elements.customerEmail.value=selectedCustomer.email||"";fields.forEach(field=>field.readOnly=true);details.hidden=false;match.textContent="Cliente encontrado. Sus datos se completaron automaticamente."}else{fields.forEach(field=>{field.value="";field.readOnly=false});details.hidden=value.length===0||Boolean(inactiveCustomer);match.textContent=inactiveCustomer?"Esta cedula pertenece a un cliente inactivo. Reactivalo desde el apartado Clientes antes de vender.":value?"No registrado. Completa los datos para guardar el cliente.":""}});
    form.addEventListener("submit",async event=>{event.preventDefault();try{if(inactiveCustomer&&cedula.value.trim()===String(inactiveCustomer.document||inactiveCustomer.cedula).trim())throw new Error("El cliente esta inactivo. Reactivalo desde el apartado Clientes antes de registrar la venta.");const items=getItems();if(!items.length)throw new Error("Agrega al menos un producto");let payload;if(selectedCustomer)payload={customerId:selectedCustomer.id,items};else{if(!form.elements.customerName.value.trim()||!form.elements.customerPhone.value.trim())throw new Error("Completa el nombre y telefono del cliente");payload={customer:{name:form.elements.customerName.value.trim(),cedula:cedula.value.trim(),phone:form.elements.customerPhone.value.trim(),email:form.elements.customerEmail.value.trim()},items}}const sale=await api("/api/sales",{method:"POST",body:JSON.stringify(payload)});closeModal();toast("Venta registrada y factura generada");showInvoice(sale);await renderSales()}catch(error){toast(error.message,true)}});
    cedula.focus();
  });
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
async function renderReports(){
  content.innerHTML=`<div class="panel"><h2>Reportes y alertas</h2><div class="toolbar"><button class="secondary" data-report="sales">Ventas</button><button class="secondary" data-report="purchases">Compras</button><button class="secondary" data-report="inventory">Inventario</button><button class="secondary" data-report="providers">Proveedores</button><button class="secondary" data-report="top-products">Mas vendidos</button><button class="secondary" data-report="income">Ingresos del mes</button><button class="danger" data-report="alerts">Alertas</button></div><div id="reportResult"></div></div>`;
  const result=$("#reportResult");
  const money=value=>`$${Number(value||0).toLocaleString("es-CO")}`;
  const date=value=>value?new Date(value).toLocaleString("es-CO"):"-";
  const showTable=(headers,rows)=>table(headers,rows.length?rows.join(""):`<tr><td class="empty" colspan="${headers.length}">No hay datos para mostrar</td></tr>`);
  const rowsOf=(items,render)=>Array.isArray(items)?items.map(render):[];
  function displayReport(type,data){
    if(type==="income")return `<div class="report-summary"><div><span>Periodo</span><strong>${escapeHtml(data.month)}</strong></div><div><span>Ventas registradas</span><strong>${Number(data.sales||0)}</strong></div><div><span>Ingresos</span><strong>${money(data.total)}</strong></div></div>`;
    if(type==="alerts")return `<section class="report-block"><h3>Productos con poco inventario</h3>${showTable(["Codigo","Producto","Categoria","Existencia","Minimo"],rowsOf(data.lowStock,p=>`<tr><td>${escapeHtml(p.code)}</td><td>${escapeHtml(p.name)}</td><td>${escapeHtml(p.category)}</td><td>${p.quantity}</td><td>${p.minStock}</td></tr>`))}</section><section class="report-block"><h3>Productos proximos a vencer</h3>${showTable(["Codigo","Producto","Vencimiento","Existencia"],rowsOf(data.expiring,p=>`<tr><td>${escapeHtml(p.code)}</td><td>${escapeHtml(p.name)}</td><td>${escapeHtml(p.expirationDate)}</td><td>${p.quantity}</td></tr>`))}</section>`;
    if(type==="sales")return showTable(["Fecha","Cliente","Cedula","Empleado","Productos","Total","Estado"],rowsOf(data,s=>`<tr><td>${escapeHtml(date(s.date))}</td><td>${escapeHtml(s.customerName||"-")}</td><td>${escapeHtml(s.customerCedula||"-")}</td><td>${escapeHtml(s.responsibleName||s.responsibleId||"-")}</td><td>${escapeHtml((s.items||[]).map(item=>`${item.name} × ${item.quantity}`).join(", "))}</td><td>${money(s.total)}</td><td>${escapeHtml(s.status||"-")}</td></tr>`));
    if(type==="purchases")return showTable(["Fecha","Proveedor","Productos","Total","Estado"],rowsOf(data,p=>`<tr><td>${escapeHtml(date(p.date))}</td><td>${escapeHtml(p.supplierName||p.supplierId||"-")}</td><td>${escapeHtml((p.items||[]).map(item=>`${item.name} × ${item.quantity}`).join(", "))}</td><td>${money(p.total)}</td><td>${escapeHtml(p.status||"-")}</td></tr>`));
    if(type==="inventory")return showTable(["Codigo","Producto","Categoria","Precio venta","Existencia","Stock minimo","Vencimiento"],rowsOf(data,p=>`<tr><td>${escapeHtml(p.code)}</td><td>${escapeHtml(p.name)}</td><td>${escapeHtml(p.category)}</td><td>${money(p.salePrice)}</td><td>${p.quantity}</td><td>${p.minStock}</td><td>${escapeHtml(p.expirationDate||"-")}</td></tr>`));
    if(type==="providers")return showTable(["Proveedor","Laboratorio","NIT","Correo","Telefono","Direccion"],rowsOf(data,p=>`<tr><td>${escapeHtml(p.name)}</td><td>${escapeHtml(p.laboratory||"-")}</td><td>${escapeHtml(p.nit||"-")}</td><td>${escapeHtml(p.email||"-")}</td><td>${escapeHtml(p.phone||"-")}</td><td>${escapeHtml(p.address||"-")}</td></tr>`));
    if(type==="top-products")return showTable(["Producto","Unidades vendidas"],rowsOf(data,p=>`<tr><td>${escapeHtml(p.name)}</td><td>${p.quantity}</td></tr>`));
    return `<p class="empty">Formato de reporte no disponible.</p>`;
  }
  content.querySelectorAll("[data-report]").forEach(btn=>btn.addEventListener("click",async()=>{try{result.innerHTML="<p class='muted'>Cargando reporte...</p>";const data=await api(`/api/reports/${btn.dataset.report}`);result.innerHTML=displayReport(btn.dataset.report,data)}catch(error){result.innerHTML="";toast(error.message,true)}}));
}

(async function restoreSession() {
  if (!token) return;
  try { const result = await api("/api/auth/me"); currentUser = result.user; if(currentUser.role==="Cliente")throw new Error("Los clientes no tienen acceso al sistema administrativo"); $("#loginView").hidden=true; $("#appView").hidden=false; buildNavigation(); route(modulesByRole[currentUser.role].includes("dashboard") ? "dashboard" : "appointments"); }
  catch (_) { token=null; sessionStorage.removeItem("dm-token"); }
})();
