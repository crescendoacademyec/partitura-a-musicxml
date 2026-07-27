import React, { useState, useRef, useCallback } from "react";

const INSTRUMENTS = [
  { value: "piano", label: "Piano" },
  { value: "violin", label: "Violín" },
  { value: "bass", label: "Bajo" },
  { value: "guitar", label: "Guitarra" },
  { value: "ukulele", label: "Ukelele" },
];

const STEPS = [
  { key: "upload", label: "Subir" },
  { key: "confirm", label: "Confirmar" },
  { key: "convert", label: "Convertir" },
  { key: "download", label: "Descargar" },
];

// Orden de estados de la app -> a qué paso del pentagrama corresponde
const STEP_INDEX = {
  idle: 0,
  preview: 1,
  processing: 2,
  done: 3,
  error: 1,
};

export default function App() {
  const [phase, setPhase] = useState("idle"); // idle | preview | processing | done | error
  const [job, setJob] = useState(null); // { id, originalName, previewUrl }
  const [instrument, setInstrument] = useState("piano");
  const [isDragging, setIsDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const fileInputRef = useRef(null);

  const activeStep = STEP_INDEX[phase] ?? 0;

  const uploadFile = useCallback(async (file) => {
    setErrorMsg("");
    const form = new FormData();
    form.append("file", file);
    form.append("instrument", instrument);

    try {
      const res = await fetch("/api/upload", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo subir el archivo.");
      setJob(data);
      setPhase("preview");
    } catch (err) {
      setErrorMsg(err.message);
      setPhase("error");
    }
  }, [instrument]);

  const handleFileSelected = (e) => {
    const file = e.target.files?.[0];
    if (file) uploadFile(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) uploadFile(file);
  };

  const handleConfirm = async () => {
    if (!job) return;
    setPhase("processing");
    setErrorMsg("");
    try {
      const res = await fetch(`/api/convert/${job.id}`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo iniciar la conversión.");
      pollStatus(job.id);
    } catch (err) {
      setErrorMsg(err.message);
      setPhase("error");
    }
  };

  const pollStatus = (id) => {
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/status/${id}`);
        const data = await res.json();
        if (data.status === "done") {
          clearInterval(interval);
          setPhase("done");
        } else if (data.status === "error") {
          clearInterval(interval);
          setErrorMsg(data.error || "Ocurrió un error durante la conversión.");
          setPhase("error");
        }
      } catch (err) {
        clearInterval(interval);
        setErrorMsg("Se perdió la conexión con el servidor.");
        setPhase("error");
      }
    }, 2500);
  };

  const reset = () => {
    setJob(null);
    setPhase("idle");
    setErrorMsg("");
  };

  const isPdf = job?.originalName?.toLowerCase().endsWith(".pdf");

  return (
    <div className="page">
      <header className="header">
        <p className="eyebrow">Convertidor de partituras</p>
        <h1 className="title">De papel a MusicXML</h1>
        <p className="subtitle">
          Sube una partitura de piano, violín, bajo, guitarra o ukelele. Confirma que
          es el archivo correcto y la app la transcribe a un archivo MusicXML editable.
        </p>
      </header>

      <div className="staff">
        <div className="staff-steps">
          {STEPS.map((step, i) => (
            <div
              key={step.key}
              className={
                "staff-step" +
                (i === activeStep ? " is-active" : "") +
                (i < activeStep ? " is-done" : "")
              }
            >
              <div className="notehead" />
              <span className="step-label">{step.label}</span>
            </div>
          ))}
        </div>
      </div>

      {phase === "idle" && (
        <div className="card">
          <h2>1. Sube tu partitura</h2>
          <p className="hint">Formatos aceptados: PDF, PNG, JPG, TIFF (máx. 40 MB).</p>

          <div
            className={"dropzone" + (isDragging ? " is-dragging" : "")}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
          >
            <p className="dz-title">Arrastra el archivo aquí</p>
            <p>o haz clic para seleccionarlo</p>
            <input
              ref={fileInputRef}
              type="file"
              className="file-input"
              accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff"
              onChange={handleFileSelected}
            />
          </div>

          <div className="field">
            <label htmlFor="instrument">Instrumento</label>
            <select
              id="instrument"
              value={instrument}
              onChange={(e) => setInstrument(e.target.value)}
            >
              {INSTRUMENTS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {phase === "preview" && job && (
        <div className="card">
          <h2>2. Confirma el archivo</h2>
          <p className="hint">Revisa que sea la partitura correcta antes de convertirla.</p>

          <div className="preview">
            {isPdf ? (
              <embed src={job.previewUrl} type="application/pdf" />
            ) : (
              <img src={job.previewUrl} alt="Previsualización de la partitura" />
            )}
          </div>

          <p className="file-meta">
            {job.originalName} · instrumento: {instrument}
          </p>

          <div className="actions">
            <button className="btn btn-primary" onClick={handleConfirm}>
              Sí, convertir a MusicXML
            </button>
            <button className="btn btn-secondary" onClick={reset}>
              Elegir otro archivo
            </button>
          </div>
        </div>
      )}

      {phase === "processing" && (
        <div className="card">
          <h2>3. Convirtiendo</h2>
          <p className="hint">
            El motor de reconocimiento está analizando la partitura. Puede tardar
            desde algunos segundos hasta unos minutos según la longitud del archivo.
          </p>
          <div className="progress">
            <div className="spinner" />
            <span className="progress-text">Procesando {job?.originalName}…</span>
          </div>
        </div>
      )}

      {phase === "done" && job && (
        <div className="card">
          <div className="result">
            <div className="check">🎼</div>
            <h3>Conversión lista</h3>
            <p>Tu partitura ya está disponible como archivo MusicXML.</p>
            <div className="actions" style={{ justifyContent: "center" }}>
              <a className="btn btn-primary" href={`/api/download/${job.id}`}>
                Descargar MusicXML
              </a>
              <button className="btn btn-secondary" onClick={reset}>
                Convertir otra partitura
              </button>
            </div>
          </div>
        </div>
      )}

      {phase === "error" && (
        <div className="card">
          <h2>Algo no salió bien</h2>
          <div className="error-box">{errorMsg}</div>
          <div className="actions">
            <button className="btn btn-secondary" onClick={reset}>
              Intentar de nuevo
            </button>
          </div>
        </div>
      )}

      <p className="footer-note">
        Motor OMR: Audiveris (AGPLv3) · Formatos de entrada: PDF / PNG / JPG / TIFF ·
        Salida: MusicXML 4.0
      </p>
    </div>
  );
}
