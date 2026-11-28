require("dotenv").config();
const path = require("path");
const express = require("express");
const { createRepository } = require("./repositories/inMemoryRepository");
const { createApiRouter } = require("./routes/apiRoutes");
const { errorHandler } = require("./middlewares/errorHandler");

function createApp(repository = createRepository()) {
  const app = express();
  app.use(express.json({ limit: "2mb" }));
  app.use(express.static(path.join(__dirname, "public")));
  app.locals.repository = repository;
  app.use("/api", createApiRouter(repository));
  app.get("/api", (req, res) => res.json({ status: "ok", name: "Drogueria Don Marcos API" }));
  app.use(errorHandler);
  return app;
}

const repository = createRepository();
const app = createApp(repository);

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  repository.init().then(() => {
    app.listen(port, () => console.log(`Servidor disponible en http://localhost:${port}`));
  }).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { app, createApp, createRepository };