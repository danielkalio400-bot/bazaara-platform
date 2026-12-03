import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Button} from '../../packages/drive-ui/src/ui.tsx';
// The Node TSX runner uses classic JSX; Next uses its own automatic JSX transform.
globalThis.React=React;
test('pending action is disabled, named and busy; it does not invent success',()=>{
 const pending=renderToStaticMarkup(React.createElement(Button,{busy:true,onClick:()=>{throw Error('render must not issue a command');}},'Booking…'));
 assert.match(pending,/aria-busy="true"/);assert.match(pending,/disabled=""/);assert.match(pending,/Booking…/);assert.match(pending,/d-button-progress/);assert.doesNotMatch(pending,/success|confirmed|completed/i);
 const ready=renderToStaticMarkup(React.createElement(Button,{},'Book ride'));
 assert.doesNotMatch(ready,/disabled=|aria-busy=|d-button-progress/);assert.match(ready,/Book ride/);
});
