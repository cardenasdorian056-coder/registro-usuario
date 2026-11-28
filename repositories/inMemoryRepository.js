const bcrypt = require("bcryptjs");
const crypto = require("crypto");

const nextId = (prefix) => `${prefix}-${crypto.randomBytes(4).toString("hex")}`;
const clone = (value) => value === undefined ? null : JSON.parse(JSON.stringify(value));

function createRepository(seed = true) {
  const state = {
    users: [],
    registrationRequests: [],
    customers: [],
    products: [],
    categories: ["Medicamentos", "Vitaminas", "Cuidado personal", "Optica", "Primeros auxilios"],
    suppliers: [],
    purchases: [],
    sales: [],
    movements: [],
    appointments: [],
    productRequests: [],
    sessions: new Map()
  };

  const methods = {
    async init() {
      if (!seed) return;
      const password = await bcrypt.hash("Demo123*", 10);
      state.users = [
        { id: "usr-admin", name: "Administrador demostracion", email: "admin@donmarcos.demo", passwordHash: password, role: "Administrador", active: true },
        { id: "usr-employee", name: "Empleado demostracion", email: "empleado@donmarcos.demo", passwordHash: password, role: "Empleado", active: true },
        { id: "usr-nurse", name: "Enfermera demostracion", email: "enfermera@donmarcos.demo", passwordHash: password, role: "Enfermera", active: true },
        { id: "usr-client", name: "Cliente demostracion", email: "cliente@donmarcos.demo", passwordHash: password, role: "Cliente", active: true }
      ];
      state.suppliers = [
        { id: "sup-1", name: "Proveedor demostrativo 1", email: "proveedor1@demo.local", phone: "3000000001", address: "Direccion demostrativa", active: true }
      ];
      state.customers = [
        { id: "cus-1", name: "Cliente demostracion", email: "cliente@donmarcos.demo", phone: "3000000000", active: true }
      ];
      state.products = [
        { id: "prd-1", code: "MED-001", name: "Acetaminofen demostrativo", description: "Producto de prueba", category: "Medicamentos", purchasePrice: 3000, salePrice: 5000, quantity: 25, minStock: 5, expirationDate: "2027-06-30", active: true },
        { id: "prd-2", code: "OPT-001", name: "Gafas demostrativas", description: "Producto de prueba para optica", category: "Optica", purchasePrice: 40000, salePrice: 65000, quantity: 3, minStock: 4, expirationDate: "", active: true }
      ];
      state.registrationRequests = [
        { id: "req-1", name: "Solicitante demostrativo", email: "nuevo@demo.local", passwordHash: await bcrypt.hash("Nuevo123*", 10), role: "Cliente", status: "Pendiente", createdAt: new Date().toISOString() }
      ];
      state.appointments = [
        { id: "apt-1", customerId: "cus-1", customerName: "Cliente demostracion", professional: "Optometra demostrativo", date: new Date().toISOString().slice(0, 10), time: "09:00", status: "Pendiente", notes: "Cita de prueba" }
      ];
    },
    snapshot() { return clone(state); },
    reset() {
      state.users = []; state.registrationRequests = []; state.customers = []; state.products = [];
      state.suppliers = []; state.purchases = []; state.sales = []; state.movements = [];
      state.appointments = []; state.productRequests = []; state.sessions = new Map();
    },
    list(collection, query = {}) {
      let rows = clone(state[collection] || []);
      if (query.active !== undefined) rows = rows.filter(r => String(r.active) === String(query.active));
      if (query.search) {
        const text = query.search.toLowerCase();
        rows = rows.filter(r => JSON.stringify(r).toLowerCase().includes(text));
      }
      if (query.category) rows = rows.filter(r => r.category === query.category);
      return rows;
    },
    get(collection, id) { return clone((state[collection] || []).find(r => r.id === id)); },
    add(collection, item) {
      const row = { id: item.id || nextId(collection.slice(0, 3)), ...item };
      state[collection].push(row);
      return clone(row);
    },
    update(collection, id, changes) {
      const row = (state[collection] || []).find(r => r.id === id);
      if (!row) return null;
      Object.assign(row, changes);
      return clone(row);
    },
    remove(collection, id) {
      const index = (state[collection] || []).findIndex(r => r.id === id);
      if (index < 0) return false;
      state[collection].splice(index, 1);
      if (collection === "users") {
        for (const [token, userId] of state.sessions) {
          if (userId === id) state.sessions.delete(token);
        }
      }
      return true;
    },
    findUserByEmail(email) { return state.users.find(u => u.email.toLowerCase() === String(email).toLowerCase()) || null;
    },
    createSession(userId) {
      const token = nextId("ses");
      state.sessions.set(token, userId);
      return token;
    },
    getSession(token) {
      const userId = state.sessions.get(token);
      return userId ? clone(state.users.find(u => u.id === userId)) : null;
    },
    deleteSession(token) { state.sessions.delete(token); }
  };
  return methods;
}

module.exports = { createRepository };
