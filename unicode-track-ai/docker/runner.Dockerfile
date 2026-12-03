FROM ubuntu:latest

LABEL org.unicodetrack.runner.version="2.0"

ENV DEBIAN_FRONTEND=noninteractive \
    NEXT_TELEMETRY_DISABLED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    NPM_CONFIG_AUDIT=false \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_PROGRESS=false \
    NPM_CONFIG_UPDATE_NOTIFIER=false

# 1. System compilers, JDK, Maven, Python, C/C++ libs, X11/noVNC GUI, and MariaDB
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    gnupg \
    bash \
    default-jdk \
    maven \
    gcc \
    g++ \
    make \
    cmake \
    pkg-config \
    libmariadb-dev \
    libsqlite3-dev \
    python3 \
    python3-pip \
    python3-tk \
    xvfb \
    openbox \
    x11vnc \
    novnc \
    websockify \
    mariadb-server \
    && mkdir -p /etc/apt/keyrings \
    && curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg \
    && echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_20.x nodistro main" > /etc/apt/sources.list.d/nodesource.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /var/lib/mysql /run/mysqld \
    && chown -R mysql:mysql /var/lib/mysql /run/mysqld \
    && mariadb-install-db --user=mysql --datadir=/var/lib/mysql >/dev/null 2>&1 || true

# 2. Pre-install common Python web/data/DB packages
RUN pip3 install --break-system-packages --no-cache-dir \
    flask fastapi uvicorn requests numpy pandas pillow mysql-connector-python pymysql || true

# 3. Pre-warm Maven plugins & common SQL/test dependencies into /opt/ut-m2-seed
RUN mkdir -p /tmp/m2seed/src/main/java /opt/ut-m2-seed && \
    cat <<'EOF' > /tmp/m2seed/pom.xml
<project xmlns="http://maven.apache.org/POM/4.0.0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 http://maven.apache.org/xsd/maven-4.0.0.xsd">
  <modelVersion>4.0.0</modelVersion>
  <groupId>com.unicodetrack</groupId>
  <artifactId>seed</artifactId>
  <version>1.0.0</version>
  <properties>
    <maven.compiler.source>17</maven.compiler.source>
    <maven.compiler.target>17</maven.compiler.target>
    <project.build.sourceEncoding>UTF-8</project.build.sourceEncoding>
  </properties>
  <dependencies>
    <dependency>
      <groupId>com.mysql</groupId>
      <artifactId>mysql-connector-j</artifactId>
      <version>8.4.0</version>
    </dependency>
    <dependency>
      <groupId>org.xerial</groupId>
      <artifactId>sqlite-jdbc</artifactId>
      <version>3.46.0.0</version>
    </dependency>
  </dependencies>
</project>
EOF
RUN cd /tmp/m2seed && \
    (mvn -B -q dependency:go-offline dependency:resolve-plugins || true) && \
    cp -r /root/.m2/* /opt/ut-m2-seed/ 2>/dev/null || true && \
    rm -rf /tmp/m2seed

# 4a. Ensure official Node.js 20 LTS + npm is installed cleanly
RUN ARCH="$(dpkg --print-architecture)" && \
    NODE_ARCH="$(if [ "$ARCH" = "arm64" ]; then echo arm64; else echo x64; fi)" && \
    curl -fsSL "https://nodejs.org/dist/v20.19.0/node-v20.19.0-linux-${NODE_ARCH}.tar.gz" -o /tmp/node.tar.gz && \
    tar -xzf /tmp/node.tar.gz -C /usr/local --strip-components=1 && \
    rm -f /tmp/node.tar.gz && \
    ln -sf /usr/local/bin/node /usr/bin/node && \
    ln -sf /usr/local/bin/npm /usr/bin/npm && \
    ln -sf /usr/local/bin/npx /usr/bin/npx && \
    node -v && npm -v

# 4b. Pre-warm React, Next.js, Vite, Express & Tailwind tarballs into /opt/ut-npm-cache
RUN mkdir -p /tmp/npmseed /opt/ut-npm-cache && \
    cd /tmp/npmseed && \
    npm init -y >/dev/null 2>&1 && \
    (NPM_CONFIG_CACHE=/opt/ut-npm-cache npm install --ignore-scripts --maxsockets=4 --no-audit --no-fund --progress=false \
      next react react-dom vite @vitejs/plugin-react typescript @types/node @types/react @types/react-dom \
      tailwindcss postcss autoprefixer express cors axios dotenv || true) && \
    rm -rf /tmp/npmseed

# Ensure /usr/share/novnc/index.html works as fallback to vnc.html
RUN if [ -f /usr/share/novnc/vnc.html ] && [ ! -f /usr/share/novnc/index.html ]; then \
      ln -s /usr/share/novnc/vnc.html /usr/share/novnc/index.html; \
    fi

WORKDIR /workspace
