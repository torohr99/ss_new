// Keep logs limited to stable, allowlisted error metadata; never serialize messages, stacks, causes, or response payloads.
function safeErrorMetadata(error) {
  const metadata = {};

  if (
    typeof error?.name === 'string' &&
    error.name.length <= 100
  ) {
    metadata.name = error.name;
  }

  if (
    typeof error?.code === 'string' &&
    error.code.length <= 100
  ) {
    metadata.code = error.code;
  }

  if (
    typeof error?.type === 'string' &&
    error.type.length <= 100
  ) {
    metadata.type = error.type;
  }

  if (
    Number.isInteger(error?.status) &&
    error.status >= 400 &&
    error.status <= 599
  ) {
    metadata.status = error.status;
  }

  if (
    typeof error?.providerReason === 'string' &&
    /^[A-Z0-9_]{1,60}$/.test(error.providerReason)
  ) {
    metadata.providerReason = error.providerReason;
  }

  for (const field of ['providerCode', 'transportCode']) {
    if (
      typeof error?.[field] === 'string' &&
      /^[a-zA-Z0-9_.-]{1,80}$/.test(error[field])
    ) {
      metadata[field] = error[field];
    }
  }

  if (
    typeof error?.transportStage === 'string' &&
    /^[a-zA-Z0-9_.-]{1,40}$/.test(error.transportStage)
  ) {
    metadata.transportStage = error.transportStage;
  }

  if (
    Number.isInteger(error?.transportResponseCode) &&
    error.transportResponseCode >= 400 &&
    error.transportResponseCode <= 599
  ) {
    metadata.transportResponseCode = error.transportResponseCode;
  }

  const safeSmtpCommands = new Set([
    'CONN', 'AUTH', 'MAIL FROM', 'RCPT TO', 'DATA',
    'STARTTLS', 'EHLO', 'HELO', 'QUIT'
  ]);
  if (safeSmtpCommands.has(error?.transportCommand)) {
    metadata.transportCommand = error.transportCommand;
  }

  if (
    typeof error?.transportName === 'string' &&
    /^[a-zA-Z0-9_.-]{1,80}$/.test(error.transportName)
  ) {
    metadata.transportName = error.transportName;
  }

  if (Object.keys(metadata).length === 0) {
    metadata.name = 'Error';
  }

  return metadata;
}

module.exports = safeErrorMetadata;
