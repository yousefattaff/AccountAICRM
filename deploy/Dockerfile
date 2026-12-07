FROM docker.n8n.io/n8nio/n8n:2.44.6

USER root

RUN mkdir -p /opt/accountai/workflows
COPY capstone/workflows/*.json /opt/accountai/workflows/
COPY workflows/02-product-rag-ingest.json /opt/accountai/workflows/02-product-rag-ingest.json
COPY deploy/entrypoint.sh /usr/local/bin/accountai-entrypoint.sh

RUN sed -i 's/\r$//' /usr/local/bin/accountai-entrypoint.sh \
    && chmod +x /usr/local/bin/accountai-entrypoint.sh \
    && chown -R node:node /opt/accountai

USER node

EXPOSE 5678

ENTRYPOINT ["/usr/local/bin/accountai-entrypoint.sh"]
