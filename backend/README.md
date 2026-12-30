# Programa compartido — protocolo v2.1

El modo compartido se añade al generador sin sustituir los modos tradicionales. El backend es un proyecto independiente de Google Apps Script, desplegado como aplicación web anónima, con **cero ámbitos OAuth de la cuenta**. No pedir permisos para planillas ni correo; si Google los solicita, revisar las referencias y servicios del proyecto antes de conceder nada.

- Salas de seis cifras aleatorias; 25 salas activas, hasta 20 servicios por sala, límite conservador 400.000 bytes y 8.500 bytes por registro. Al vencimiento no se entregan datos; se purgan al próximo acceso, y se reserva el código 30 días antes de permitir reutilización. Vencimiento mensual + 60 días, con mínimo de siete y máximo de 120 días desde creación.
- Bloques separados por ID y versión. Permite varias propuestas por fecha, no sobrescribe versiones ajenas, un reintento del mismo bloque es idempotente.
- Los campos de 13 roles son tuplas de himnario, número y estrofas; el catálogo recupera nombres. Solo mes, comunidad y datos de SD se guardan. Ensayos y marca de agua permanecen locales. No cargar información personal. El código es acceso compartido, no autenticación fuerte.
- Límites aproximados mediante caché para ingresos nuevos (24/minuto, 100/hora) y creación (6/minuto, 12/hora). Las solicitudes con generación válida no consumen el cupo de ingreso. No constituye una garantía contra denegación de servicio de un endpoint público. No hay listado público de salas. No subir archivos ni credenciales.
- La copia JSON editable contiene únicamente los datos guardados más el texto local de ensayos. No contiene el código ni la generación; se recupera como sala nueva. El PNG no se exporta a JSON.
- El cliente llama a la URL de implementación con POST JSON como `text/plain;charset=UTF-8`, sin credenciales. Si el servicio no está disponible, los modos tradicionales siguen operativos; el usuario puede exportar la última copia ya recuperada previa confirmación.

## Pruebas
En la raíz del repositorio:
```
node --check app.js
node --check compartido.js
node --check < backend/Code.gs
node --test tests/repeticiones.test.cjs tests/compartido-backend.test.cjs
```

Para comparar el PDF real al de main antes de esta mejora, guardar los bundles oficiales de jsPDF 2.5.1 y AutoTable 3.5.23 como jspdf.js y autotable.js en una carpeta independiente, indicar su ruta en HIMNOS_LIBS y ejecutar:
```
node --test tests/compartido-pdf.test.cjs
```

Para probar el navegador con API local simulada usando el mismo Code.gs, Node y Playwright, disponer de Edge (Windows) o Chromium instalado para Playwright (otro sistema); opcional HIMNOS_CHROMIUM con ruta del ejecutable:
```
node tests/compartido-flujos.cjs
```
No crea salas reales. Probar también la API publicada con datos ficticios y un navegador sin sesión antes de integrar en main. No es necesario publicar los scripts de prueba ni los datos de prueba como entradas de la aplicación.

Reversión: revertir el merge de GitHub sin reescribir historial; los modos originales no dependen del servicio. Si hiciera falta desactivar la memoria, archivar únicamente la implementación de este proyecto Apps Script.
