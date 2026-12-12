// Enginuity: build, then publish to Vercel using the link this project already has.
// Run from the project root:   node deploy.mjs
// Preview only (changes nothing online):   node deploy.mjs --dry
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const dry = process.argv.includes('--dry');
const say = (m) => console.log(m);
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { stdio: 'inherit', shell: true, cwd: root, ...opts });
const out = (cmd, args) => (spawnSync(cmd, args, { shell: true, cwd: root, encoding: 'utf8' }).stdout ?? '').trim();

if (!fs.existsSync(path.join(root, 'package.json'))) { console.error('Run this from the project root (the folder with package.json).'); process.exit(1); }

// 1. Build first. If this fails nothing goes live.
say('\n1/3  Building the site...');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
if (pkg.scripts?.build) {
  if (dry) say('     (dry run) would run: npm run build');
  else if (run('npm', ['run', 'build']).status !== 0) { console.error('\nThe build failed, so nothing was published. Fix the errors above (or send them to me) and run again.'); process.exit(1); }
} else say('     No build script found, skipping.');

// 2. Publish the way this project is linked.
const viaCli = fs.existsSync(path.join(root, '.vercel', 'project.json'));
const inGit = out('git', ['rev-parse', '--is-inside-work-tree']) === 'true';
const hasRemote = inGit && out('git', ['remote']).length > 0;

if (viaCli) {
  say('\n2/3  Publishing with the Vercel link (.vercel) ...');
  if (dry) say('     (dry run) would run: npx vercel --prod --yes');
  else if (run('npx', ['vercel', '--prod', '--yes']).status !== 0) { console.error('\nVercel did not finish. If it asks you to log in, run:  npx vercel login   then try again.'); process.exit(1); }
} else if (hasRemote) {
  say('\n2/3  Publishing through Git (Vercel builds every push to the main branch)...');
  const branch = out('git', ['rev-parse', '--abbrev-ref', 'HEAD']) || 'main';
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  if (dry) say(`     (dry run) would run: git add -A, git commit -m "Update ${stamp}", git push origin ${branch}`);
  else {
    run('git', ['add', '-A']);
    run('git', ['commit', '-m', `"Update ${stamp}"`]);
    if (run('git', ['push', 'origin', branch]).status !== 0) { console.error('\nThe push did not work. Check your Git login, then try again.'); process.exit(1); }
  }
} else {
  console.error('\nThis folder is not linked to Vercel yet. Run once:  npx vercel link   then run this again.');
  process.exit(1);
}

say('\n3/3  Done. Give Vercel a minute, then hard-refresh your live site with Ctrl+Shift+R.');
say('     If something looks wrong, Vercel keeps every earlier version: open the project on vercel.com, Deployments, and promote a previous one.\n');
