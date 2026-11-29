const test = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../../server");
const { createRepository: makeRepository } = require("../../repositories/inMemoryRepository");

async function start() {
  const repository = makeRepository(true);
  await repository.init();
  const app = createApp(repository);
  const server = app.listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  return { server, base: `http://127.0.0.1:${server.address().port}`, repository };
}

test("inicio de sesion, proteccion y dashboard", async () => {
  const { server, base } = await start();
  try {
    let response = await fetch(`${base}/api/dashboard`);
    assert.equal(response.status, 401);
    response = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "admin@donmarcos.demo", password: "Demo123*" }) });
    assert.equal(response.status, 200);
    const login = await response.json();
    response = await fetch(`${base}/api/dashboard`, { headers: { authorization: `Bearer ${login.token}` } });
    assert.equal(response.status, 200);
  } finally { server.close(); }
});

test("venta actualiza inventario y permiso empleado puede operar", async () => {
  const { server, base } = await start();
  try {
    let response = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "empleado@donmarcos.demo", password: "Demo123*" }) });
    const employee = await response.json();
    response = await fetch(`${base}/api/sales`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${employee.token}` }, body: JSON.stringify({ customerId: "cus-1", items: [{ productId: "prd-1", quantity: 2 }] }) });
    assert.equal(response.status, 201);
    const sale = await response.json();
    assert.equal(sale.total, 10000);
    response = await fetch(`${base}/api/appointments`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${employee.token}` }, body: JSON.stringify({ customerName: "Paciente empleado", professional: "Optometra empleado", date: "2027-02-10", time: "11:00" }) });
    assert.equal(response.status, 201);
  } finally { server.close(); }
});

test("cliente requiere cedula, se vincula a la venta y aparece en la factura", async () => {
  const { server, base } = await start();
  try {
    let response = await fetch(`${base}/api/auth/login`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "empleado@donmarcos.demo", password: "Demo123*" })
    });
    const employee = await response.json();
    const headers = { "content-type": "application/json", authorization: `Bearer ${employee.token}` };
    const customerData = { name: "Cliente de prueba", cedula: "12345678901", phone: "3000000000", email: "" };

    response = await fetch(`${base}/api/customers`, { method: "POST", headers, body: JSON.stringify(customerData) });
    assert.equal(response.status, 201);
    const customer = await response.json();
    assert.equal(customer.document, customerData.cedula);
    assert.equal(customer.cedula, customerData.cedula);

    response = await fetch(`${base}/api/customers`, { method: "POST", headers, body: JSON.stringify(customerData) });
    assert.equal(response.status, 409);

    response = await fetch(`${base}/api/sales`, {
      method: "POST", headers,
      body: JSON.stringify({ customerId: customer.id, items: [{ productId: "prd-1", quantity: 1 }] })
    });
    assert.equal(response.status, 201);
    const sale = await response.json();
    assert.equal(sale.customerCedula, customerData.cedula);
    assert.equal(sale.customerName, customerData.name);
    assert.equal(sale.items[0].unitPrice, 5000);
    assert.equal(sale.items[0].subtotal, 5000);
    assert.equal(sale.total, 5000);
    assert.equal(sale.responsibleId, employee.user.id);
  } finally { server.close(); }
});

test("usuario se agrega una sola vez, puede editarse con foto y cliente no ve el inventario administrativo", async () => {
  const { server, base } = await start();
  try {
    let response = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "admin@donmarcos.demo", password: "Demo123*" }) });
    const admin = await response.json();
    const payload = { name: "Usuario foto", email: "foto@demo.local", cedula: "1000000077", password: "Foto12345", role: "Empleado", photo: "data:image/png;base64,aGVsbG8=" };
    const createOptions = { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${admin.token}` }, body: JSON.stringify(payload) };
    const createResponses = await Promise.all([fetch(`${base}/api/users`, createOptions), fetch(`${base}/api/users`, createOptions)]);
    const createStatuses = createResponses.map(result => result.status).sort();
    assert.deepEqual(createStatuses, [201, 400]);
    const created = await createResponses.find(result => result.status === 201).json();
    response = await fetch(`${base}/api/users/${created.id}`, { method: "PUT", headers: { "content-type": "application/json", authorization: `Bearer ${admin.token}`, "x-edit-password": "1234" }, body: JSON.stringify({ name: "Usuario editado" }) });
    assert.equal((await response.json()).name, "Usuario editado");
    response = await fetch(`${base}/api/users`, { headers: { authorization: `Bearer ${admin.token}` } });
    const users = await response.json();
    assert.equal(users.filter(user => user.email === payload.email).length, 1);
    assert.equal(users.find(user => user.id === created.id).photo, payload.photo);

    response = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "cliente@donmarcos.demo", password: "Demo123*" }) });
    assert.equal(response.status, 403);

    response = await fetch(`${base}/api/users/${created.id}`, { method: "DELETE", headers: { authorization: `Bearer ${admin.token}` } });
    assert.equal(response.status, 403);
    response = await fetch(`${base}/api/users/${created.id}`, { method: "DELETE", headers: { authorization: `Bearer ${admin.token}`, "x-edit-password": "1234" } });
    assert.equal(response.status, 200);
  } finally { server.close(); }
});

test("enfermera puede vender y administrar citas; cliente consulta horarios sin nombres", async () => {
  const { server, base } = await start();
  try {
    let response = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "enfermera@donmarcos.demo", password: "Demo123*" }) });
    const nurse = await response.json();
    response = await fetch(`${base}/api/products`, { headers: { authorization: `Bearer ${nurse.token}` } });
    const products = await response.json();
    assert.equal(products[0].purchasePrice, undefined);
    response = await fetch(`${base}/api/sales`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${nurse.token}` }, body: JSON.stringify({ customerId: "cus-1", items: [{ productId: "prd-1", quantity: 1 }] }) });
    assert.equal(response.status, 201);
    response = await fetch(`${base}/api/appointments`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${nurse.token}` }, body: JSON.stringify({ customerName: "Paciente de prueba", professional: "Optometra 2", date: "2027-01-15", time: "10:00" }) });
    assert.equal(response.status, 201);
    const appointment = await response.json();
    response = await fetch(`${base}/api/appointments/${appointment.id}`, { method: "PUT", headers: { "content-type": "application/json", authorization: `Bearer ${nurse.token}` }, body: JSON.stringify({ status: "Confirmada" }) });
    assert.equal(response.status, 403);
    response = await fetch(`${base}/api/appointments/${appointment.id}`, { method: "PUT", headers: { "content-type": "application/json", authorization: `Bearer ${nurse.token}`, "x-edit-password": "1234" }, body: JSON.stringify({ status: "Confirmada" }) });
    assert.equal(response.status, 200);
    response = await fetch(`${base}/api/appointments/${appointment.id}`, { method: "DELETE", headers: { authorization: `Bearer ${nurse.token}` } });
    assert.equal(response.status, 403);
    response = await fetch(`${base}/api/appointments/${appointment.id}`, { method: "DELETE", headers: { authorization: `Bearer ${nurse.token}`, "x-edit-password": "1234" } });
    assert.equal(response.status, 200);
    response = await fetch(`${base}/api/public/appointments`);
    const schedule = await response.json();
    assert.ok(schedule.length > 0);
    assert.equal(schedule[0].customerName, undefined);
  } finally { server.close(); }
});

test("perfil propio y modificaciones requieren la clave de confirmacion", async () => {
  const { server, base } = await start();
  try {
    let response = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "empleado@donmarcos.demo", password: "Demo123*" }) });
    const employee = await response.json();
    response = await fetch(`${base}/api/profile`, { method: "PUT", headers: { "content-type": "application/json", authorization: `Bearer ${employee.token}` }, body: JSON.stringify({ name: "Cambio no autorizado" }) });
    assert.equal(response.status, 403);
    response = await fetch(`${base}/api/profile`, { method: "PUT", headers: { "content-type": "application/json", authorization: `Bearer ${employee.token}`, "x-edit-password": "1234" }, body: JSON.stringify({ name: "Empleado actualizado" }) });
    assert.equal((await response.json()).user.name, "Empleado actualizado");
    response = await fetch(`${base}/api/users`, { headers: { authorization: `Bearer ${employee.token}` } });
    assert.equal(response.status, 403);
  } finally { server.close(); }
});

test("panel muestra analiticas vacias y calcula ventas al registrar transacciones", async () => {
  const { server, base } = await start();
  try {
    let response = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "admin@donmarcos.demo", password: "Demo123*" }) });
    const admin = await response.json();
    response = await fetch(`${base}/api/dashboard/analytics`, { headers: { authorization: `Bearer ${admin.token}` } });
    let analytics = await response.json();
    assert.deepEqual(analytics.salesByDay, []);
    assert.equal(analytics.topProduct, null);
    assert.equal(analytics.leastSoldProduct, null);
    assert.equal(analytics.topEmployee, null);
    assert.equal(analytics.frequentCustomer, null);

    response = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "empleado@donmarcos.demo", password: "Demo123*" }) });
    const employee = await response.json();
    response = await fetch(`${base}/api/sales`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${employee.token}` }, body: JSON.stringify({ customerId: "cus-1", items: [{ productId: "prd-1", quantity: 3 }] }) });
    assert.equal(response.status, 201);

    response = await fetch(`${base}/api/dashboard/analytics`, { headers: { authorization: `Bearer ${admin.token}` } });
    analytics = await response.json();
    assert.equal(analytics.salesByDay.length, 1);
    assert.equal(analytics.salesByDay[0].revenue, 15000);
    assert.equal(analytics.topProduct.name, "Acetaminofen demostrativo");
    assert.equal(analytics.topProduct.units, 3);
    assert.equal(analytics.leastSoldProduct.name, "Acetaminofen demostrativo");
    assert.equal(analytics.topEmployee.name, "Empleado demostracion");
    assert.equal(analytics.frequentCustomer.name, "Cliente demostracion");

    response = await fetch(`${base}/api/dashboard/analytics`, { headers: { authorization: `Bearer ${employee.token}` } });
    analytics = await response.json();
    assert.equal(analytics.topEmployee, undefined);
    assert.equal(analytics.frequentCustomer, undefined);
    const dashboard = await (await fetch(`${base}/api/dashboard`, { headers: { authorization: `Bearer ${employee.token}` } })).json();
  } finally { server.close(); }
});

test("cerrar sesion revoca el acceso del usuario", async () => {
  const { server, base } = await start();
  try {
    let response = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "empleado@donmarcos.demo", password: "Demo123*" }) });
    const employee = await response.json();
    response = await fetch(`${base}/api/auth/logout`, { method: "POST", headers: { authorization: `Bearer ${employee.token}` } });
    assert.equal(response.status, 200);
    response = await fetch(`${base}/api/profile`, { headers: { authorization: `Bearer ${employee.token}` } });
    assert.equal(response.status, 401);
  } finally { server.close(); }
});
