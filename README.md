# Drogueria Don Marcos

Sistema de gestion de inventario, ventas, compras y citas construido con Node.js, Express, HTML, CSS y JavaScript. Incluye almacenamiento en MariaDB/MySQL mediante `mysql2` y un repositorio en memoria para desarrollo sin base de datos.

## Instalacion

```powershell
npm install
```

Copie `.env.example` a `.env`. En XAMPP, inicie Apache y MySQL (MariaDB), importe `database/schema.sql` en phpMyAdmin y revise en `.env` `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` y `DB_PASSWORD` para que coincidan con su instalacion local. `DB_DRIVER=mysql` activa MariaDB; use `DB_DRIVER=memory` para ejecutar con datos temporales. No comparta ni suba `.env` a Git. Si la base se importo antes de agregar la columna `product_name_snapshot`, ejecute una vez `database/migrations/001_movement_name_snapshot.sql` desde phpMyAdmin. En bases existentes, el servidor agrega automaticamente el codigo unico de categoria al iniciar; tambien puede ejecutar `database/migrations/002_category_code.sql` manualmente desde phpMyAdmin.

## Ejecucion

```powershell
npm start
```

Abra `http://localhost:3000`.

## Arquitectura

- `config`: pool de conexiones MariaDB/MySQL desde variables de entorno.
- `repositories`: implementaciones intercambiables MariaDB/MySQL y memoria.
- `services`: reglas de negocio y operaciones compuestas.
- `controllers`: disponible para ampliar el MVC; las rutas REST actuales coordinan la capa de servicio.
- `routes`: API REST protegida y rutas de autenticacion.
- `middlewares`: autenticacion, autorizacion y errores.
- `validators`: validaciones reutilizables.
- `public`: HTML, CSS y JavaScript sin frameworks frontend.
- `tests/unit` y `tests/integration`: pruebas aisladas.

El esquema SQL esta en `database/schema.sql`; es compatible con MariaDB 10.4 de XAMPP y crea `drogueria_don_marcos`, sus tablas, indices, claves foraneas y datos demostrativos. El servidor selecciona la base de datos indicada por `DB_DRIVER` al iniciar. Las cuentas demostrativas usan `Demo123*`; cambie o elimine esas cuentas antes de usar datos reales.

## Credenciales demostrativas

Contrasena comun: `Demo123*`

| Rol | Correo |
|---|---|
| Administrador | `admin@donmarcos.demo` |
| Empleado | `empleado@donmarcos.demo` |
| Enfermera | `enfermera@donmarcos.demo` |

Todas son cuentas ficticias identificadas como demostracion.
Los perfiles aceptan foto JPG, PNG o WebP de hasta 1 MB. En modo MariaDB, los cambios quedan persistidos; en modo memoria se pierden al reiniciar.

## Ventas, compras y codigos de barras

Los formularios de ventas y compras solicitan el codigo del producto (o aceptan un lector de codigo de barras que lo escriba como teclado); al ingresarlo, el nombre y la categoria se muestran automaticamente desde el catalogo. El producto se agrega al detalle con su precio correspondiente. Las ventas solicitan la cedula del cliente, reutilizan clientes registrados o guardan los datos de uno nuevo, y generan una factura imprimible con fecha, hora, cliente, productos, cantidades, precios y empleado responsable. Los usuarios del sistema deben registrar su cedula.

## API principal

- `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`
- `/api/users`, `/api/customers`
- `/api/products`, `/api/categories`
- `/api/suppliers`, `/api/purchases`, `/api/sales`
- `/api/movements`, `/api/appointments`
- `/api/dashboard`, `/api/reports/*`

Las rutas verifican el rol en backend. Administradores tienen acceso completo y pueden consultar a todos los usuarios; empleados pueden operar ventas, citas e inventario; enfermeras pueden registrar ventas y administrar citas/horarios. Los clientes no inician sesion en el sistema administrativo y pueden consultar el horario publico, que no revela nombres de pacientes. La clave `1234` (configurable por entorno) es una confirmacion temporal requerida para editar o eliminar datos. El cierre de sesion borra el token del navegador y revoca la sesion en memoria. La autenticacion no usa cookies ni JWT firmado y no debe considerarse una solucion de produccion.

El panel calcula una grafica diaria de ventas, productos más/menos vendidos y, solo para el administrador, empleado con más ventas y cliente más frecuente. Los indicadores se calculan desde ventas reales de la memoria activa; si no existen transacciones, el panel muestra estados vacios en vez de inventar resultados.

## Pruebas

```powershell
npm test
npm run test:unit
npm run test:integration
```

Para incluir la prueba transaccional contra MariaDB de XAMPP (usa los registros demostrativos y revierte los cambios al terminar):

```powershell
$env:RUN_MYSQL_INTEGRATION = "1"
npm test
Remove-Item Env:RUN_MYSQL_INTEGRATION
```

## Historias de usuario

**HU-001 - Iniciar sesion**  
Como usuario registrado, quiero iniciar sesion con mis credenciales para acceder a las funciones de mi rol. Criterios: validar correo y contrasena, rechazar credenciales incorrectas y bloquear rutas sin permiso.

**HU-003 - Gestionar usuarios**  
Como administrador, quiero crear y actualizar usuarios para asignar roles y desactivar cuentas.

**HU-004 - Gestionar clientes**  
Como empleado o administrador, quiero registrar y consultar clientes para relacionarlos con ventas e historial.

**HU-005 - Gestionar productos**  
Como administrador, quiero crear, editar y desactivar productos para mantener el catalogo e inventario.

**HU-006 - Consultar inventario**  
Como empleado, quiero consultar los productos y sus existencias desde el modulo de productos para operar comercialmente.

**HU-007 - Registrar proveedores**  
Como administrador, quiero administrar proveedores para vincularlos a compras.

**HU-008 - Registrar compras**  
Como administrador o empleado autorizado, quiero registrar compras para calcular totales y sumar existencias.

**HU-009 - Registrar ventas**  
Como administrador o empleado, quiero vender productos dentro del inventario disponible y generar movimientos de salida.

**HU-010 - Ajustar movimientos**  
Como administrador o empleado, quiero registrar entradas, salidas y ajustes autorizados con responsable y motivo.

**HU-011 - Gestionar citas**  
Como enfermera o administrador, quiero crear, modificar y cancelar citas sin duplicar un horario del profesional.

**HU-014 - Consultar reportes**  
Como administrador, quiero consultar ventas, compras, inventario y alertas para tomar decisiones.

## Requisitos funcionales

| Codigo | Requisito verificable |
|---|---|
| RF-001 | El sistema autentica correos y contrasenas registradas mediante bcrypt. |
| RF-002 | El sistema rechaza credenciales incorrectas con estado HTTP 401. |
| RF-003 | Las rutas administrativas rechazan roles no autorizados con estado HTTP 403. |
| RF-004 | La solicitud de registro crea un registro Pendiente sin usuario activo. |
| RF-005 | Aprobar una solicitud crea exactamente un usuario activo con el mismo correo y rol. |
| RF-006 | Administrador puede crear, consultar y actualizar usuarios. |
| RF-007 | Los usuarios pueden desactivarse y no pueden iniciar sesion mientras estan inactivos. |
| RF-008 | Administrador y empleado pueden consultar y registrar clientes. |
| RF-009 | Producto requiere codigo unico, nombre, categoria y precios no negativos. |
| RF-010 | El inventario identifica cantidad cero y cantidades menores o iguales al stock minimo. |
| RF-011 | Administrador puede registrar, editar y desactivar productos y proveedores. |
| RF-012 | Compra confirma proveedor y producto, suma cantidades y genera entrada. |
| RF-013 | Venta rechaza cantidad mayor a la existencia y resta el inventario al confirmar. |
| RF-014 | Todo movimiento registra producto, tipo, cantidad, fecha, responsable y motivo. |
| RF-015 | Cita rechaza profesional, fecha y hora duplicados no cancelados. |
| RF-016 | Cita admite solo Pendiente, Confirmada, Atendida o Cancelada. |
| RF-018 | Dashboard calcula indicadores a partir de datos simulados actuales. |
| RF-019 | Reportes exponen ventas, compras, inventario y alertas. |

## Requisitos no funcionales

| Codigo | Criterio verificable |
|---|---|
| RNF-001 | Las contrasenas de demostracion se almacenan como hash bcrypt. |
| RNF-002 | Entradas obligatorias, emails, numeros y roles son validados en backend. |
| RNF-003 | Errores de operacion se devuelven en JSON con estado y mensaje comprensible. |
| RNF-004 | El frontend es adaptable desde resoluciones de escritorio hasta 800 px. |
| RNF-005 | Las operaciones principales requieren menos de 1 segundo con datos locales de prueba. |
| RNF-006 | Servicios y repositorios pueden sustituirse sin cambiar controladores HTTP ni frontend. |
| RNF-007 | El proyecto mantiene separacion entre rutas, servicios, repositorios, validadores y UI. |
| RNF-008 | La interfaz usa variables CSS para los colores principales y HTML semantico. |
| RNF-009 | Los formularios muestran mensajes y bloquean datos invalidos basicos. |
| RNF-010 | El servidor conserva datos solo durante la ejecucion; reiniciar restablece semillas. |
| RNF-011 | Las pruebas unitarias e integrales pueden ejecutarse con `npm test`. |
| RNF-012 | No se requiere MySQL, XAMPP ni credenciales externas en esta etapa. |

## Casos de prueba ejecutables

- Inicio correcto e incorrecto.
- Rutas sin token y roles no autorizados.
- Solicitud pendiente, aprobacion y acceso posterior.
- Validaciones de usuario y producto.
- Compra que suma inventario.
- Venta valida e inventario insuficiente.
- Movimiento de inventario.
- Colision de horarios de citas.
