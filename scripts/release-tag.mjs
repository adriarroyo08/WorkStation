import { execFileSync } from 'node:child_process';
import { releaseTag } from '../shared/release.ts';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const version = (sha) => JSON.parse(git('show', `${sha}:app/package.json`)).version;
const tags = git('ls-remote', '--tags', '--refs', 'origin')
  .split('\n')
  .map((line) => line.split('refs/tags/')[1]);
const tag = releaseTag(version(process.env.BEFORE), version('HEAD'), tags);
if (tag) console.log(`tag=${tag}`);
