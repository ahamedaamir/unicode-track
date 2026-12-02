FROM ubuntu:latest

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    bash \
    default-jdk \
    maven \
    gcc \
    g++ \
    make \
    python3 \
    python3-pip \
    python3-tk \
    nodejs \
    npm \
    xvfb \
    openbox \
    x11vnc \
    novnc \
    websockify \
    mariadb-server \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /var/lib/mysql /run/mysqld \
    && chown -R mysql:mysql /var/lib/mysql /run/mysqld \
    && mariadb-install-db --user=mysql --datadir=/var/lib/mysql >/dev/null 2>&1 || true

# Ensure /usr/share/novnc/index.html works as fallback to vnc.html
RUN if [ -f /usr/share/novnc/vnc.html ] && [ ! -f /usr/share/novnc/index.html ]; then \
      ln -s /usr/share/novnc/vnc.html /usr/share/novnc/index.html; \
    fi

WORKDIR /workspace
