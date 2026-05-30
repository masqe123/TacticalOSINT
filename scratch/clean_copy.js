const fs = require('fs');
const path = require('path');

const sourceDir = 'c:\\Users\\MSI\\Desktop\\TacticalOSINT';
const targetDir = 'c:\\Users\\MSI\\Desktop\\TacticalOSINT_Clean';

console.log(`Starting clean copy from: ${sourceDir}`);
console.log(`Target clean directory: ${targetDir}`);

// Exclude patterns
const excludeDirs = ['.git', 'node_modules', '.next', 'brain', '.gemini', 'pgdata', 'collector-data', 'telegram-data'];
const excludeFiles = ['.env']; // We will create a clean .env instead

function copyFolderRecursiveSync(source, target) {
  let files = [];

  // Check if folder needs to be created
  const targetFolder = target;
  if (!fs.existsSync(targetFolder)) {
    fs.mkdirSync(targetFolder, { recursive: true });
  }

  // Copy
  if (fs.lstatSync(source).isDirectory()) {
    files = fs.readdirSync(source);
    files.forEach(function (file) {
      const curSource = path.join(source, file);
      const curTarget = path.join(target, file);

      // Exclude check
      if (fs.lstatSync(curSource).isDirectory()) {
        if (excludeDirs.includes(file)) {
          console.log(`Excluding directory: ${curSource}`);
          return;
        }
        copyFolderRecursiveSync(curSource, curTarget);
      } else {
        // Exclude root html/png debug files
        if (source === sourceDir) {
          if (file.endsWith('.png') || file.endsWith('.html')) {
            console.log(`Excluding root debug file: ${file}`);
            return;
          }
        }
        
        if (excludeFiles.includes(file)) {
          console.log(`Excluding sensitive file: ${curSource}`);
          return;
        }

        fs.copyFileSync(curSource, curTarget);
      }
    });
  }
}

try {
  // 1. Copy recursively
  copyFolderRecursiveSync(sourceDir, targetDir);
  console.log('Recursive file copy completed.');

  // 2. Create a clean .env at the target root
  const cleanEnvContent = `# Postgres Database Configuration
POSTGRES_USER=postgres
POSTGRES_PASSWORD=postgres
POSTGRES_DB=postgres
DATABASE_URL=postgresql://postgres:postgres@db:5432/postgres

# API Endpoint
NEXT_PUBLIC_API_URL=http://localhost:8000

# Ollama Configuration
OLLAMA_HOST=http://host.docker.internal:11434
OLLAMA_MODEL=gemma3:12b-it-q4_K_M

# Playwright Twitter Scraper Credentials
TWITTER_EMAIL=your-twitter-email@example.com
TWITTER_USERNAME=your_twitter_username
TWITTER_PASSWORD=your_twitter_password
`;

  fs.writeFileSync(path.join(targetDir, '.env'), cleanEnvContent, 'utf8');
  console.log('Cleaned .env file created at target root.');

  // 3. Create a clean .env at the target collector root
  const cleanCollectorEnvContent = `# Express Server Port
PORT=8080

# Twitter Login Credentials
TWITTER_EMAIL=your_email@gmail.com
TWITTER_USERNAME=your_username
TWITTER_PASSWORD=your_password
`;

  const collectorTargetDir = path.join(targetDir, 'collector');
  if (fs.existsSync(collectorTargetDir)) {
    fs.writeFileSync(path.join(collectorTargetDir, '.env'), cleanCollectorEnvContent, 'utf8');
    console.log('Cleaned .env file created in target collector folder.');
  }

  console.log('\n==================================================');
  console.log('🎉 GitHub için temizlenmiş kopya başarıyla oluşturuldu!');
  console.log(`📁 Konum: ${targetDir}`);
  console.log('==================================================');

} catch (err) {
  console.error('Hata oluştu:', err);
}
