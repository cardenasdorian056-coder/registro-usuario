// Conexion deshabilitada por decision del proyecto.
// Este modulo es un marcador para preparar una futura adaptacion MySQL:
// exporte aqui solo la configuracion/cliente y mantenga los repositorios desacoplados.
module.exports = {
  enabled: false,
  getStatus: () => "Repositorio en memoria activo; MySQL no esta configurado"
};