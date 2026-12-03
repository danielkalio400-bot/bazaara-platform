import test from 'node:test';
import assert from 'node:assert/strict';
import {bookingURL} from '../../workspace-web/lib/booking-url.mjs';

test('Old Workspace Booking defaults to the native app on 3072',()=>{
  assert.equal(bookingURL({}),'http://localhost:3072/');
});
test('The redirect supports explicit and shared deployment URL configuration',()=>{
  assert.equal(bookingURL({BOOKING_APP_ORIGIN:'https://booking.example/app/'}),'https://booking.example/app/');
  assert.equal(bookingURL({NEXT_PUBLIC_BAZAARA_APP_URLS:'{"booking":"https://booking.example/"}'}),'https://booking.example/');
});
test('Malformed maps and unsafe redirect destinations use the safe default',()=>{
  for(const value of ['javascript:alert(1)','https://user:secret@example.com','/internet/booking','https://'])assert.equal(bookingURL({BOOKING_APP_ORIGIN:value}),'http://localhost:3072/');
  assert.equal(bookingURL({NEXT_PUBLIC_BAZAARA_APP_URLS:'{invalid'}),'http://localhost:3072/');
});
test('A stale URL mapping cannot loop back to the old Workspace Booking route',()=>{
  for(const value of ['http://localhost:3021/internet/booking','http://localhost:3021/internet/booking/','https://workspace.example/internet/booking?view=apps'])assert.equal(bookingURL({NEXT_PUBLIC_BAZAARA_APP_URLS:JSON.stringify({booking:value})}),'http://localhost:3072/');
});
