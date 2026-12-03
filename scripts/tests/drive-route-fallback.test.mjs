import test from 'node:test';import assert from 'node:assert/strict';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import RouteFallback from '../../packages/drive-ui/src/RouteFallback.tsx';
for(const name of ['Bazaara Drive','Bazaara Driver','Bazaara Drive website','Bazaara Operations','Bazaara Admin']){
 test(name+' loading communicates only progress',()=>{const html=renderToStaticMarkup(React.createElement(RouteFallback,{name}));assert.match(html,/aria-busy="true"/);assert.match(html,/role="status"/);assert.match(html,/aria-hidden="true"/);assert.doesNotMatch(html,/payment successful|trip completed|Ride booked/i);});
 test(name+' failure remains unconfirmed with a retry control',()=>{const html=renderToStaticMarkup(React.createElement(RouteFallback,{name,failed:true,onRetry:()=>{}}));assert.match(html,/role="alert"/);assert.match(html,/status is unconfirmed/);assert.match(html,/type="button"/);assert.doesNotMatch(html,/bz-route-skeleton/);});
}
