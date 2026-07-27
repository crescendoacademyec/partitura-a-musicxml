# Partitura → MusicXML

Aplicación web para subir una partitura (piano, violín, bajo, guitarra o ukelele),
confirmarla visualmente y convertirla a un archivo **MusicXML** usando el motor de
reconocimiento óptico de música (OMR) **Audiveris**.

## Cómo está armado

```
partitura-a-musicxml/
├── docker-compose.yml
├── backend/          → API en Node.js/Express + Audiveris (Java, vía .deb)
│   ├── Dockerfile
│   └── src/server.js
└── frontend/         → React + Vite, servido por nginx
    ├── Dockerfile
    └── src/App.jsx
```

Flujo: **subir → previsualizar → confirmar → convertir (Audiveris) → descargar .musicxml/.mxl**

## Requisitos

- Docker y Docker Compose instalados.
- Conexión a internet la primera vez que construyas la imagen del backend
  (descarga el instalador `.deb` de Audiveris, ~70 MB).

## Cómo levantarlo

```bash
cd partitura-a-musicxml
docker compose up --build
```

Luego abre **http://localhost:8080**

La primera construcción tarda varios minutos (descarga Node, Audiveris y sus
dependencias). Las siguientes veces será mucho más rápido gracias a la caché de Docker.

## Notas importantes antes de usarlo en serio

1. **No pude ejecutar ni probar este proyecto en el entorno donde lo escribí**
   (no tengo acceso a internet ni Docker ahí), así que constrúyelo y pruébalo tú.
   Lo más probable es que necesites ajustar cositas menores. Los puntos con más
   probabilidad de necesitar un ajuste:

   - **Nombre del binario de Audiveris.** El Dockerfile asume que tras instalar el
     `.deb` el comando se llama `Audiveris` (con mayúscula, como en la documentación
     oficial). Si el build falla en el paso `which Audiveris`, entra al contenedor
     (`docker compose run backend bash`) y revisa con `dpkg -L audiveris | grep bin`
     cuál es el nombre y la ruta reales, y ajusta `src/server.js` (línea de `spawn`).

   - **Flags del modo batch.** Uso `-batch -export -output <dir> -- <archivo>`, que
     es lo documentado por Audiveris para procesar sin interfaz gráfica. Si tu versión
     difiere, corre `docker compose run backend Audiveris -help` para confirmar los
     nombres exactos de las opciones.

   - **Versión de Audiveris.** El Dockerfile fija `AUDIVERIS_VERSION=5.9.0`. Puedes
     subirla a una más reciente cambiando esa variable arriba del archivo (revisa
     nombres de assets en https://github.com/Audiveris/audiveris/releases).

2. **Calidad del reconocimiento.** Audiveris funciona mejor con partituras **impresas**
   y escaneadas con buena resolución (300 dpi o más). No reconoce partituras manuscritas.
   Fotos tomadas con el celular, torcidas o con sombras, dan peores resultados — si
   ese es tu caso principal, vale la pena evaluar también `oemer` (motor basado en
   deep learning, pensado justamente para fotos de celular) como alternativa o
   complemento.

3. **Persistencia de trabajos.** Ahora mismo el estado de cada conversión vive en
   memoria (`Map` en `server.js`). Si reinicias el contenedor a mitad de una
   conversión, se pierde. Para producción real, cambia esto por Redis o una tabla
   en base de datos.

4. **Seguridad / multiusuario.** Este prototipo no tiene autenticación ni límites de
   uso por usuario — cualquiera con acceso a la URL puede subir archivos. Antes de
   exponerlo públicamente, agrega al menos límite de tamaño/tasa y, si aplica, login.

## Cómo probar sin Docker (desarrollo)

Backend:
```bash
cd backend
npm install
# Necesitas Audiveris instalado localmente y accesible en el PATH como "Audiveris"
npm run dev
```

Frontend:
```bash
cd frontend
npm install
npm run dev
```

El frontend en modo dev (`npm run dev`, puerto 5173) ya está configurado en
`vite.config.js` para redirigir las llamadas a `/api` hacia `http://localhost:3001`.

## Próximos pasos sugeridos

- Agregar cola de trabajos (BullMQ + Redis) si esperas varias conversiones simultáneas.
- Mostrar el log de Audiveris en la interfaz para diagnosticar partituras que fallan.
- Permitir editar/corregir el MusicXML resultante antes de descargarlo (por ejemplo
  embebiendo un visor como OpenSheetMusicDisplay).
- Empaquetar como app de escritorio instalable con Tauri o Electron si en el futuro
  quieres una versión nativa además de la web.
