import express from "express";
import cors from "cors";
import multer from "multer";
import { v4 as uuidv4 } from "uuid";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOAD_DIR = path.join(__dirname, "..", "uploads");
const RESULTS_DIR = path.join(__dirname, "..", "results");

for (const dir of [UPLOAD_DIR, RESULTS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

// Extensiones que aceptamos como "partitura" de entrada
const ALLOWED_EXT = new Set([".pdf", ".png", ".jpg", ".jpeg", ".tif", ".tiff", ".bmp"]);

// --- Almacén de trabajos en memoria (MVP) ---
// Para producción: reemplazar por Redis / base de datos, ya que esto se
// pierde si el proceso se reinicia y no escala a más de una instancia.
const jobs = new Map();
/*
  job = {
    id, originalName, ext, uploadPath, instrument,
    status: "uploaded" | "processing" | "done" | "error",
    resultPath, log, error
  }
*/

const app = express();
app.use(cors());
app.use(express.json());

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const id = uuidv4();
    const ext = path.extname(file.originalname).toLowerCase();
    file.jobId = id; // lo recuperamos después en la ruta
    cb(null, `${id}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 40 * 1024 * 1024 }, // 40 MB
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXT.has(ext)) {
      return cb(new Error(`Formato no soportado: ${ext}. Usa PDF, PNG, JPG o TIFF.`));
    }
    cb(null, true);
  },
});

// --- 1. Subir el archivo ---
app.post("/api/upload", upload.single("file"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No se recibió ningún archivo." });
  }

  const id = req.file.jobId;
  const ext = path.extname(req.file.originalname).toLowerCase();
  const instrument = req.body.instrument || "no especificado";

  jobs.set(id, {
    id,
    originalName: req.file.originalname,
    ext,
    uploadPath: req.file.path,
    instrument,
    status: "uploaded",
    resultPath: null,
    log: "",
    error: null,
  });

  res.json({
    id,
    originalName: req.file.originalname,
    previewUrl: `/api/preview/${id}`,
    instrument,
  });
});

// --- 2. Previsualizar el archivo subido (antes de confirmar) ---
app.get("/api/preview/:id", (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).send("No encontrado");
  res.sendFile(job.uploadPath);
});

// --- 3. Confirmar y lanzar la conversión con Audiveris ---
app.post("/api/convert/:id", (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: "Trabajo no encontrado" });
  if (job.status === "processing") {
    return res.status(409).json({ error: "Ya se está procesando" });
  }

  job.status = "processing";
  job.error = null;
  res.json({ id: job.id, status: job.status });

  runAudiveris(job).catch((err) => {
    job.status = "error";
    job.error = err.message;
  });
});

// --- 4. Consultar el estado ---
app.get("/api/status/:id", (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: "Trabajo no encontrado" });
  res.json({
    id: job.id,
    status: job.status,
    error: job.error,
  });
});

// --- 5. Descargar el MusicXML resultante ---
app.get("/api/download/:id", (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: "Trabajo no encontrado" });
  if (job.status !== "done" || !job.resultPath) {
    return res.status(409).json({ error: "La conversión todavía no terminó" });
  }
  const downloadName = path.basename(job.originalName, job.ext) + path.extname(job.resultPath);
  res.download(job.resultPath, downloadName);
});

function runAudiveris(job) {
  return new Promise((resolve, reject) => {
    const outputDir = path.join(RESULTS_DIR, job.id);
    fs.mkdirSync(outputDir, { recursive: true });

    // NOTA: estos son los flags documentados del modo batch de Audiveris
    // (-batch = sin interfaz gráfica, -export = generar MusicXML, -output = carpeta destino).
    // Si tu versión de Audiveris difiere, corre `Audiveris -help` dentro del contenedor
    // para confirmar los nombres exactos de las opciones.
    const args = ["-batch", "-export", "-output", outputDir, "--", job.uploadPath];

    const proc = spawn("Audiveris", args, { cwd: outputDir });

    proc.stdout.on("data", (d) => (job.log += d.toString()));
    proc.stderr.on("data", (d) => (job.log += d.toString()));

    proc.on("error", (err) => {
      reject(new Error(`No se pudo ejecutar Audiveris: ${err.message}`));
    });

    proc.on("close", (code) => {
      if (code !== 0) {
        return reject(new Error(`Audiveris terminó con código ${code}. Revisa el log del trabajo.`));
      }

      const resultFile = findMusicXmlOutput(outputDir);
      if (!resultFile) {
        return reject(new Error("Audiveris terminó pero no se encontró el archivo MusicXML de salida."));
      }

      job.resultPath = resultFile;
      job.status = "done";
      resolve();
    });
  });
}

// Busca recursivamente el .mxl (MusicXML comprimido) o .xml generado por Audiveris
function findMusicXmlOutput(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findMusicXmlOutput(full);
      if (found) return found;
    } else if (entry.name.endsWith(".mxl") || entry.name.endsWith(".xml")) {
      return full;
    }
  }
  return null;
}

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`API escuchando en http://localhost:${PORT}`);
});
