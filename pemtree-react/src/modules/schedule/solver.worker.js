import { PolicyRegistry } from './policy.js';
import { resolverCSP } from './solver.js';

self.onmessage = (event) => {
    const { requestId, policyParams, solverInput } = event.data || {};
    try {
        const policy = PolicyRegistry.resolvePolicy(policyParams);
        const result = resolverCSP({
            ...solverInput,
            policy,
        });
        self.postMessage({ requestId, result });
    } catch (error) {
        self.postMessage({
            requestId,
            error: error?.message || 'Error ejecutando el optimizador en Web Worker',
        });
    }
};
