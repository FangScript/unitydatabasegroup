FROM documenso/documenso@sha256:0a3221a7075fd88f029bfb132c1bf863f70cc8b2c2302535b983b6b47eca52c2 AS upstream
FROM upstream AS patch
USER root
COPY canvas.node /tmp/rebuilt.node
RUN set -eu; find / -xdev -type f -name 'skia.linux-x64-musl.node' > /tmp/modules; \
    mkdir /overlay; find / -xdev -type f -path '*/@napi-rs/canvas/package.json' > /overlay/compat-manifests; \
    test -s /tmp/modules; while read -r file; do \
      dir=$(dirname "$file"); \
      node -e 'const p=require(process.argv[1]); if(p.version!=="0.1.83" || p.name!=="@napi-rs/canvas-linux-x64-musl") process.exit(1)' "$dir/package.json"; \
      mkdir -p "/overlay$dir"; cp /tmp/rebuilt.node "/overlay$file"; \
    done < /tmp/modules
FROM upstream
COPY --from=patch /overlay/ /
COPY smoke.cjs /opt/compat.cjs
RUN node /opt/compat.cjs
