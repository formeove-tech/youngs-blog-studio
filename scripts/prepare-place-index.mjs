import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Keep the existing Render build command (npm test) and leave local tests offline.
if (process.env.RENDER === 'true' && process.env.IS_PULL_REQUEST !== 'true') {
  // Existing Render services use npm test as their entire build command.
  const depsInstall=spawnSync('npm',['ci','--ignore-scripts','--no-audit','--no-fund'],{stdio:'inherit'});
  if(depsInstall.status!==0)throw new Error('Cannot install the browser audio encoder');
  const deps = mkdtempSync(path.join(tmpdir(), 'youngs-place-deps-'));
  try {
    const install = spawnSync('python3', [
      '-m', 'pip', 'install', '--disable-pip-version-check', '--only-binary=:all:',
      '--target', deps, 'imageio-ffmpeg==0.6.0', 'duckdb==1.4.3', 'pyproj==3.7.2'
    ], {stdio: 'inherit'});
    if (install.error) throw install.error;
    if (install.status !== 0) process.exitCode = install.status ?? 1;
    else {
      const audio=spawnSync('python3',['-c',`import imageio_ffmpeg,shutil,pathlib
pathlib.Path("data").mkdir(exist_ok=True)
shutil.copy(imageio_ffmpeg.get_ffmpeg_exe(),"data/ffmpeg")
pathlib.Path("data/ffmpeg").chmod(0o755)`],{stdio:'inherit',env:{...process.env,PYTHONPATH:deps}});
      if(audio.status!==0) throw new Error('Missing audio encoder');
      const build = spawnSync('python3', ['scripts/build-place-index.py'], {
        stdio: 'inherit', env: {...process.env, PYTHONPATH: deps}
      });
      if (build.error) throw build.error;
      process.exitCode = build.status ?? 1;
    }
  } finally {
    rmSync(deps, {force: true, recursive: true});
  }
}
