/** El servidor real, que además informa su memoria a quien lo lanzó. */
export { default } from '../src/servidor';

process.on('message', () => process.send?.(process.memoryUsage().rss));
