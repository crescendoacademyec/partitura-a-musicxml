# --- Backend: Node.js API + motor OMR Audiveris ---
FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive
ENV AUDIVERIS_VERSION=5.9.0

# Dependencias base: Node.js, curl, y librerías necesarias para la .deb de Audiveris
RUN apt-get update && apt-get install -y \
    curl \
    ca-certificates \
    gnupg \
    && curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y nodejs \
    && rm -rf /var/lib/apt/lists/*

# Descarga e instala Audiveris (incluye su propio JRE, no hace falta instalar Java aparte)
# Nota: si Audiveris publica una versión más nueva, actualiza AUDIVERIS_VERSION arriba.
RUN curl -fsSL -o /tmp/audiveris.deb \
    "https://github.com/Audiveris/audiveris/releases/download/${AUDIVERIS_VERSION}/Audiveris-${AUDIVERIS_VERSION}-ubuntu24.04-x86_64.deb" \
    && apt-get update \
    && apt-get install -y /tmp/audiveris.deb \
    && rm /tmp/audiveris.deb \
    && rm -rf /var/lib/apt/lists/*

# Verifica que el binario quedó disponible en PATH (normalmente como "Audiveris")
RUN which Audiveris || echo "AVISO: revisa el nombre exacto del binario con 'dpkg -L audiveris'"

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY src ./src

RUN mkdir -p /app/uploads /app/results

EXPOSE 3001

CMD ["node", "src/server.js"]
