FROM golang:1.22-alpine AS build

WORKDIR /src
COPY go.mod ./
RUN go mod download
COPY . .
RUN go mod tidy
RUN go build -o /runner .

FROM debian:bookworm-slim AS nsjail-build

ARG NSJAIL_REF=master
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        autoconf \
        bison \
        ca-certificates \
        flex \
        g++ \
        gcc \
        git \
        libnl-route-3-dev \
        libprotobuf-dev \
        libseccomp-dev \
        libtool \
        make \
        pkg-config \
        protobuf-compiler \
    && git clone --depth=1 --branch "${NSJAIL_REF}" https://github.com/google/nsjail.git /src/nsjail \
    && make -C /src/nsjail \
    && strip /src/nsjail/nsjail \
    && /src/nsjail/nsjail --help >/dev/null

FROM debian:bookworm-slim
COPY languages /app/languages
COPY setup_env.sh /app/setup_env.sh
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    unzip \
    libnl-route-3-200 \
    libprotobuf32 \
    libseccomp2 \
    jq \
    && sed -i 's/\r$//' /app/setup_env.sh \
    && chmod +x /app/setup_env.sh \
    && cd /app && ./setup_env.sh \
    && curl -fsSL https://packages.microsoft.com/config/debian/12/packages-microsoft-prod.deb -o /tmp/packages-microsoft-prod.deb \
    && dpkg -i /tmp/packages-microsoft-prod.deb \
    && rm -f /tmp/packages-microsoft-prod.deb \
    && apt-get update && apt-get install -y --no-install-recommends dotnet-sdk-8.0 \
    && curl -fsSL https://github.com/JetBrains/kotlin/releases/download/v2.0.21/kotlin-compiler-2.0.21.zip -o /tmp/kotlin.zip \
    && unzip -q /tmp/kotlin.zip -d /opt \
    && ln -sf /opt/kotlinc/bin/kotlinc /usr/local/bin/kotlinc \
    && rm -f /tmp/kotlin.zip \
    && apt-get purge -y curl unzip \
    && apt-get autoremove -y \
    && rm -rf /var/lib/apt/lists/*

COPY --from=build /runner /usr/local/bin/opencontest-runner
COPY --from=nsjail-build /src/nsjail/nsjail /usr/local/bin/nsjail
COPY languages /app/languages
WORKDIR /app
ENV NSJAIL_BIN=/usr/local/bin/nsjail
ENV LANGUAGES_DIR=/app/languages
ENV DOTNET_CLI_TELEMETRY_OPTOUT=1
ENV DOTNET_NOLOGO=1
CMD ["opencontest-runner"]
