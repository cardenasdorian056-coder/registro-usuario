const bcrypt = require("bcryptjs");
const crypto = require("crypto");

const nextId = (prefix) => `${prefix}-${crypto.randomBytes(4).toString("hex")}`;
const clone = (value) => value === undefined ? null : JSON.parse(JSON.stringify(value));

function createRepository(seed = true) {
  const state = {
    users: [],
    customers: [],
    products: [],
    categories: [
      { id: "cat-001", code: "CAT-001", name: "Medicamentos" },
      { id: "cat-002", code: "CAT-002", name: "Vitaminas" },
      { id: "cat-003", code: "CAT-003", name: "Cuidado personal" },
      { id: "cat-004", code: "CAT-004", name: "Optica" },
      { id: "cat-005", code: "CAT-005", name: "Primeros auxilios" }
    ],
    suppliers: [],
    purchases: [],
    sales: [],
    movements: [],
    appointments: [],
    sessions: new Map()
  };

  const methods = {
    async init() {
      if (!seed) return;
      const password = await bcrypt.hash("Demo123*", 10);
      state.users = [
        { id: "usr-admin", name: "Administrador demostracion", email: "admin@donmarcos.demo", cedula: "1000000001", passwordHash: password, role: "Administrador", active: true },
        { id: "usr-employee", name: "Empleado demostracion", email: "empleado@donmarcos.demo", cedula: "1000000002", passwordHash: password, role: "Empleado", active: true },
        { id: "usr-nurse", name: "Enfermera demostracion", email: "enfermera@donmarcos.demo", cedula: "1000000003", passwordHash: password, role: "Enfermera", active: true },
        { id: "usr-client", name: "Cliente demostracion", email: "cliente@donmarcos.demo", cedula: "1000000004", passwordHash: password, role: "Cliente", active: true }
      ];
      state.suppliers = [
        { id: "sup-1", name: "Proveedor demostrativo 1", nit: "900000001", email: "proveedor1@demo.local", phone: "3000000001", address: "Direccion demostrativa", laboratory: "Laboratorio demostrativo", active: true }
      ];
      state.customers = [
        { id: "cus-1", name: "Cliente demostracion", document: "1000000000", email: "cliente@donmarcos.demo", phone: "3000000000", cedula: "1000000000", active: true }
      ];
      state.products = [
        { id: "prd-1", code: "MED-001", name: "Acetaminofen demostrativo", description: "Producto de prueba", category: "Medicamentos", categoryCode: "CAT-001", supplierId: "sup-1", purchasePrice: 3000, salePrice: 5000, quantity: 25, minStock: 5, netWeight: "500 mg", entryDate: "2026-11-01", expirationDate: "2027-06-30", active: true },
        { id: "prd-2", code: "OPT-001", name: "Gafas demostrativas", description: "Producto de prueba para optica", category: "Optica", categoryCode: "CAT-004", supplierId: "sup-1", purchasePrice: 40000, salePrice: 65000, quantity: 3, minStock: 4, netWeight: "1 unidad", entryDate: "2026-11-01", expirationDate: "", active: true }
      ];
      state.appointments = [
        { id: "apt-1", customerId: "cus-1", customerName: "Cliente demostracion", professional: "Optometra demostrativo", date: new Date().toISOString().slice(0, 10), time: "09:00", status: "Pendiente", notes: "Cita de prueba" }
      ];
    },
    snapshot() { return clone(state); },
    reset() {
      state.users = []; state.customers = []; state.products = [];
      state.suppliers = []; state.purchases = []; state.sales = []; state.movements = [];
      state.appointments = []; state.sessions = new Map();
    },
    async transaction(work) {
      const snapshot = Object.fromEntries(Object.entries(state).map(([key, value]) => [
        key, key === "sessions" ? new Map(value) : clone(value)
      ]));
      try {
        return await work();
      } catch (error) {
        for (const [key, value] of Object.entries(snapshot)) state[key] = value;
        throw error;
      }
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
    addCategory(code, name) {
      if (!state.categories.some(category => category.code.toLowerCase() === code.toLowerCase() || category.name.toLowerCase() === name.toLowerCase())) {
        state.categories.push({ id: nextId("cat"), code, name });
      }
      return state.categories.find(category => category.code.toLowerCase() === code.toLowerCase() || category.name.toLowerCase() === name.toLowerCase());
    },
    updateCategory(oldName, code, newName) {
      const index = state.categories.findIndex(category => category.name === oldName);
      if (index < 0) return null;
      state.categories[index].code = code;
      state.categories[index].name = newName;
      state.products.forEach(product => {
        if (product.category === oldName) { product.category = newName; product.categoryCode = code; }
      });
      return { code, name: newName };
    },
    removeCategory(name) {
      const index = state.categories.findIndex(category => category.name === name);
      if (index < 0) return false;
      if (state.products.some(product => product.category === name)) return false;
      state.categories.splice(index, 1);
      return true;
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
      const token = `ses-${crypto.randomBytes(32).toString("hex")}`;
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
