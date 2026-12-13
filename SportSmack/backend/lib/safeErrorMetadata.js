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
    typeof error?.providerCode === 'string' &&
    /^[a-zA-Z0-9_.-]{1,80}$/.test(error.providerCode)
  ) {
    metadata.providerCode = error.providerCode;
  }

  if (Object.keys(metadata).length === 0) {
    metadata.name = 'Error';
  }

  return metadata;
}

module.exports = safeErrorMetadata;
