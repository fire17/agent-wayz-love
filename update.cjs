'use strict'
// Explicit, source-only updates for independent clones. Check every worktree
// before changing either. Keep release SDKs and live journals out of Git.
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const {parseArgs} = require('node:util')
function inspect(dir, repo, branch) {
  const git = (...args) => execFileSync('git', ['-C',dir,...args],
    {encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
  function clean() {
    const origin = git('config','--get','remote.origin.url').replace(/\.git$/i,'').toLowerCase()
    if (!['https://github.com/','git@github.com:'].includes(origin.slice(0,-repo.length)) ||
        !origin.endsWith(repo.toLowerCase())) throw Error('Unexpected origin for '+repo)
    if (git('branch','--show-current') !== branch) throw Error(repo+' requires branch '+branch)
    if (git('status','--porcelain','--untracked-files=normal')) throw Error(repo+' has local edits. Save them on a branch first.')
  }
  clean()
  const before=git('rev-parse','HEAD')
  git('fetch','--no-tags','origin','refs/heads/'+branch)
  const after=git('rev-parse','--verify','FETCH_HEAD^{commit}')
  if (git('merge-base',before,after)!==before) throw Error(repo+' is ahead or diverged. Review it manually.')
  console.log(repo,branch,before.slice(0,10),after===before?'current':'→ '+after.slice(0,10))
  return () => {
    clean()
    if (git('rev-parse','HEAD')!==before) throw Error('HEAD changed during review in '+repo)
    if (after!==before) git('merge','--ff-only','--no-overwrite-ignore',after)
    if (git('rev-parse','HEAD')!==after) throw Error('Unexpected result in '+repo)
  }
}
function run(args) {
  const {values}=parseArgs({args,options:{apply:{type:'boolean'},love:{type:'string'}}})
  const work=[inspect(__dirname,'fire17/agent-wayz-love','main')]
  if(values.love)work.push(inspect(path.resolve(values.love),'fire17/Love','love'))
  if(values.apply)for(const apply of work)apply()
  else console.log('Preview only. Run with --apply to fast-forward source.')
}
if(require.main===module)try{run(process.argv.slice(2))}catch(error){console.error(error.message);process.exitCode=1}
module.exports={inspect}
