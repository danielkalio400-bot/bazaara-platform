import { DOMAIN_OWNERS, RELEASE } from '../../../packages/ecosystem-contracts/src/index.mjs';
import { boundedJson } from './ai.mjs';

export function capabilityRegistry({ config, searchReady = false }) {
  const identities = Object.keys(config.keys).length, models = config.models.filter(model => model.configured);
  const publishConfigured = Object.values(config.keys).some(key => key.scopes.some(scope => scope.startsWith('events:publish:')));
  const modelIdentity = Object.values(config.keys).some(key => key.scopes.some(scope => scope.startsWith('ai:')));
  const searchIdentity = Object.values(config.keys).some(key => key.scopes.includes('tool:search:public'));
  const flags = id => config.flags[id]?.enabled !== false && (config.flags[id]?.percentage ?? 100) > 0;
  const enabledModels = models.length > 0 && flags('nova.generate');
  return { release:RELEASE,ready:true,
    capabilities:[
      { id:'ecosystem.capabilities',owner:'ecosystem',boundaries:['public'],required_scopes:[],status:'available',message:'Versioned capability discovery and domain ownership registry are available.',dependencies:[] },
      { id:'events.publish',owner:'ecosystem',boundaries:['public','private','enterprise'],required_scopes:['events:publish:<boundary>'],status:publishConfigured && flags('events.publish') ? 'available' : 'not_configured',message:publishConfigured ? 'Authenticated domain publishers may submit compact reference events. Domain source-of-truth outboxes remain owned by their existing services.' : 'Configure workload identities and scopes before publishing events.',dependencies:['trusted-workload-identity'] },
      { id:'events.delivery',owner:'ecosystem',boundaries:['public','private','enterprise'],required_scopes:['events:consume:<boundary>'],status:config.subscriptions.length ? 'available' : 'not_configured',message:'Pull-based durable deliveries use leases, retries and a dead-letter queue; product consumers must explicitly connect.',dependencies:['configured-consumers'] },
      { id:'nova.generate',owner:'nova',boundaries:[...new Set(models.flatMap(model => model.boundaries))],required_scopes:['ai:<boundary>'],status:enabledModels && modelIdentity ? 'limited' : 'not_configured',message:enabledModels && modelIdentity ? 'Configured text/reasoning routes enforce scope, context, token/cost budgets and citation membership. Model health and factual entailment are not independently certified.' : 'Connect an authorized text/reasoning model and workload identity to enable Nova generation.',dependencies:['configured-model-route','trusted-workload-identity'] },
      { id:'search.query',owner:'search',boundaries:['public'],required_scopes:['tool:search:public'],status:config.searchOrigin && searchIdentity && flags('search.query') ? searchReady ? 'available' : 'dependency_unavailable' : 'not_configured',message:'Public queries use the fixed BSearch gateway through an authorized connector. Private and enterprise requests never fall back to the public web.',dependencies:['search-api','trusted-workload-identity'] },
      { id:'private.search',owner:'search',boundaries:['private','enterprise'],required_scopes:[],status:'not_configured',message:'Mailbox, Cloud and enterprise search require their product-owned permission-filtered connectors. This service does not read their databases.',dependencies:['bazid-domain-authorization','private-index-connectors'] },
      { id:'nova.vision-speech',owner:'nova',boundaries:[],required_scopes:[],status:'not_configured',message:'Vision, speech, on-device inference and regional processing policies require separate configured adapters.',dependencies:['vision-speech-model-adapters'] },
      { id:'bazid.context',owner:'bazid',boundaries:['private','enterprise'],required_scopes:[],status:'limited',message:'BazID remains the identity authority. Workload context must be issued by a trusted product server after current user/workspace authorization; this broker does not accept browser identity headers.',dependencies:['trusted-product-connector'] },
    ],
    domains:Object.entries(DOMAIN_OWNERS).map(([id,owns]) => ({id,owns})),
    integration:{ event_delivery:'at-least-once',model_routes_configured:models.length,bazid_context:'trusted-service-delegation-required',domain_data:'source-of-truth databases remain separately owned' },
  };
}
export async function searchDependency(config, fetchImpl = fetch) {
  if (!config.searchOrigin) return false;
  try { const response = await fetchImpl(`${config.searchOrigin}/health/ready`,{ redirect:'error',signal:AbortSignal.timeout(2000) }); const data = await boundedJson(response,32000); return response.ok && (data.ready === true || data.ok === true); } catch { return false; }
}
