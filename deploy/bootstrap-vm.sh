#!/usr/bin/env bash
# METAL PRO SUITE — Oracle Always Free VM bootstrap
# (docs/DEPLOYMENT_PLAN.md §7 Phase 2, steps 3 + 5).
#
# Run as root on the fresh Ubuntu 24.04 (arm64) instance:
#   scp deploy/bootstrap-vm.sh ubuntu@<VM_IP>:/tmp/
#   ssh ubuntu@<VM_IP> 'sudo bash /tmp/bootstrap-vm.sh'
#
# Does: wait for cloud-init -> harden (ufw 22/80/443, unattended upgrades,
# SSH key-only) -> install Docker Engine + compose plugin with log rotation
# -> clone the repo to /opt/metalpro.
# Afterwards (driven from the operator machine): ARM proof (Phase 2 step 4),
# `docker compose up -d` (step 6), watchdog timer (step 7).

set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

REPO_URL="https://github.com/rjvtayam/metal_pro_suite.git"
INSTALL_DIR="/opt/metalpro"

log() { printf '\n==> %s\n' "$*"; }

# --- Phase 2 step 3: wait out cloud-init (first boot holds the apt lock) ---
log "Waiting for cloud-init"
cloud-init status --wait || true

log "Updating package index"
apt-get update -y

# --- Hardening: host firewall (only 22/80/443, plan §7 step 3) ---
# 22 stays open to 0.0.0.0/0 for bring-up; tighten to the admin IP in
# Phase 7 (plan §10 runbook) once the address is stable.
log "Hardening: ufw (allow 22/80/443, deny everything else in)"
apt-get install -y ufw
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp comment 'SSH'
ufw allow 80/tcp comment 'HTTP (Caddy)'
ufw allow 443/tcp comment 'HTTPS (Caddy)'
ufw --force enable
ufw status verbose

# --- Hardening: unattended security updates ---
log "Hardening: unattended security updates"
apt-get install -y unattended-upgrades
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF

# --- Hardening: SSH key-only auth ---
# sshd takes the FIRST value for each setting and Includes sshd_config.d/*.conf
# from the top of the main config, so a 10- prefix beats cloud-init's 50-.
# Only apply when a key is actually installed — never lock ourselves out.
log "Hardening: SSH key-only authentication"
if [ -s /home/ubuntu/.ssh/authorized_keys ]; then
	cat > /etc/ssh/sshd_config.d/10-metalpro-keyonly.conf <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
EOF
	systemctl reload ssh
	echo "password auth disabled (authorized_keys present)"
else
	echo "WARNING: /home/ubuntu/.ssh/authorized_keys empty — password auth left on" >&2
fi

# --- Phase 2 step 5: Docker Engine + compose plugin (official repo) ---
log "Installing Docker Engine + compose plugin"
apt-get install -y ca-certificates curl git
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
	-o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "${VERSION_CODENAME}") stable" \
	> /etc/apt/sources.list.d/docker.list
apt-get update -y
apt-get install -y docker-ce docker-ce-cli containerd.io \
	docker-buildx-plugin docker-compose-plugin

# Bounded container logs — an unbounded json-file log grows the boot disk
# (plan §10: the VM must stay healthy unattended).
mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" }
}
EOF
systemctl enable --now docker
systemctl restart docker

# Compose without sudo for the `ubuntu` operator.
usermod -aG docker ubuntu

# --- Phase 2 step 5: clone the repo ---
log "Cloning ${REPO_URL} -> ${INSTALL_DIR}"
if [ -d "${INSTALL_DIR}/.git" ]; then
	git -C "${INSTALL_DIR}" fetch --all --prune
	git -C "${INSTALL_DIR}" pull --ff-only
else
	git clone "${REPO_URL}" "${INSTALL_DIR}"
fi

log "Done"
echo "docker:        $(docker --version)"
echo "compose:       $(docker compose version)"
echo "repo:          ${INSTALL_DIR} @ $(git -C "${INSTALL_DIR}" rev-parse --short HEAD)"
echo "ufw:           $(ufw status | head -n1)"
echo
echo "Next (Phase 2 step 4 — ARM proof): build the image and render a PDF."
