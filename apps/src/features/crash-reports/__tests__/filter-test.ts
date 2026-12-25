import type { ErrorEvent } from '@sentry/react-native';

import { cleanEvent } from '../filter';

const phone = { os: 'iOS', osVersion: '19.1' };

test('keeps what finds the place in the code, and nothing about the phone around it', () => {
  const event = {
    type: undefined,
    message: 'an@example.com',
    transaction: '/wallet/my-vouchers/CAFE-1234-FAKE',
    server_name: 'An’s iPhone',
    tags: { area: 'an@example.com' },
    exception: {
      values: [{
        type: 'an@example.com',
        value: 'an@example.com',
        module: 'an@example.com',
        mechanism: { type: 'onerror', handled: false, data: { token: 'fake' } },
        stacktrace: {
          frames: [
            { filename: 'app:///main.jsbundle', abs_path: '/var/an/main.jsbundle', function: 'sync', lineno: 1, colno: 20, in_app: true, vars: { steps: 8123 }, context_line: 'steps = 8123' },
            { filename: 'https://api.invalid/x?token=fake', function: 'load' },
          ],
        },
      }],
    },
    debug_meta: {
      images: [
        { type: 'sourcemap', code_file: 'app:///main.jsbundle', debug_id: 'aaaa-bbbb' },
        { type: 'sourcemap', code_file: '/var/an/main.jsbundle', debug_id: 'cccc' },
      ],
    },
  } as unknown as ErrorEvent;

  expect(JSON.parse(JSON.stringify(cleanEvent(event, null, phone)))).toEqual({
    platform: 'javascript',
    tags: {},
    contexts: { os: { name: 'iOS', version: '19.1' } },
    exception: {
      values: [{
        type: 'Error',
        mechanism: { type: 'onerror', handled: false },
        stacktrace: { frames: [{ filename: 'app:///main.jsbundle', function: 'sync', lineno: 1, colno: 20, in_app: true }, { function: 'load' }] },
      }],
    },
    debug_meta: { images: [{ type: 'sourcemap', code_file: 'app:///main.jsbundle', debug_id: 'aaaa-bbbb' }] },
  });
});
