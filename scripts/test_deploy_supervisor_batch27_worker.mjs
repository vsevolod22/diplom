// Isolated subprocess fixture; never invokes the deployment CLI or an engine.
import { requireDeploySupervisor } from './deploy-supervisor.mjs';
const [, , root, mode = 'hold'] = process.argv;
try {
  const lease = requireDeploySupervisor(root);
  lease.verify();
  console.log(JSON.stringify({ ready: true, pid: process.pid, identity: lease.identity }));

  if (mode === 'hold') {
    setTimeout(() => process.exit(0), 12000);
  }
} catch {
  console.log(JSON.stringify({ ready: false, pid: process.pid }));
  process.exitCode = 23;
}
