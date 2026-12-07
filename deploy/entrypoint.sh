#!/bin/sh
set -eu

USER_FOLDER="${N8N_USER_FOLDER:-/home/node/.n8n}"
MARKER_FILE="${USER_FOLDER}/.accountai-imported-v1"
WORKFLOW_DIR="/opt/accountai/workflows"

mkdir -p "${USER_FOLDER}"

if [ "${AUTO_IMPORT_WORKFLOWS:-true}" = "true" ]; then
  if [ ! -f "${MARKER_FILE}" ] || [ "${FORCE_REIMPORT_WORKFLOWS:-false}" = "true" ]; then
    echo "[accountai] Importing workflows from ${WORKFLOW_DIR} into ${USER_FOLDER}..."
    n8n import:workflow --separate --input="${WORKFLOW_DIR}"
    touch "${MARKER_FILE}"
    echo "[accountai] Workflow import complete."
  else
    echo "[accountai] Workflows already imported (${MARKER_FILE}); skipping."
  fi
else
  echo "[accountai] AUTO_IMPORT_WORKFLOWS=false; skipping automatic import."
fi

echo "[accountai] Starting n8n..."
exec n8n start
