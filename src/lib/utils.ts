/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export function isPreviewEnv() {
  return window.location.hostname.includes('aistudio') 
      || window.location.hostname.includes('localhost')
      || window.location.hostname.includes('run.app'); // AI Studio Preview often uses run.app
}
