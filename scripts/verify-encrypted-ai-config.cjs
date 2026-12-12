const fs = require('node:fs');
const path = require('node:path');
const { app, safeStorage } = require('electron');

app.setName('vastra-browser');

app.whenReady().then(() => {
  const userData = path.join(app.getPath('appData'), 'vastra-browser');
  const filePath = path.join(userData, 'vastra-agent-ai.json');
  const result = { userData, exists: fs.existsSync(filePath), secureStorage: safeStorage.isEncryptionAvailable(), hasApiKey: false };
  if (result.exists && result.secureStorage) {
    const envelope = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const plaintext = safeStorage.decryptString(Buffer.from(envelope.encrypted, 'base64'));
    const config = JSON.parse(plaintext);
    result.hasApiKey = typeof config.apiKey === 'string' && config.apiKey.length > 0;
    result.provider = config.provider || null;
    result.reasonerModel = config.reasonerModel || config.model || null;
    result.plannerModel = config.plannerModel || null;
    result.visionModel = config.visionModel || null;
  }
  const serialized = `${JSON.stringify(result, null, 2)}\n`;
  if (process.env.VASTRA_AI_STATUS_OUTPUT) fs.writeFileSync(process.env.VASTRA_AI_STATUS_OUTPUT, serialized, 'utf8');
  else process.stdout.write(serialized);
  app.quit();
}).catch((error) => {
  const serialized = `${JSON.stringify({ error: String(error?.stack || error) }, null, 2)}\n`;
  if (process.env.VASTRA_AI_STATUS_OUTPUT) fs.writeFileSync(process.env.VASTRA_AI_STATUS_OUTPUT, serialized, 'utf8');
  else process.stderr.write(serialized);
  app.exit(1);
});
