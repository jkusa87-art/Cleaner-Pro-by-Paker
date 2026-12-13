'use strict';
const path = require('path');
const os = require('os');

const env = (k, d = '') => process.env[k] || d;
const SYSTEM_ROOT = env('SystemRoot', 'C:\\Windows');
const LOCAL = env('LOCALAPPDATA', path.join(os.homedir(), 'AppData', 'Local'));
const ROAMING = env('APPDATA', path.join(os.homedir(), 'AppData', 'Roaming'));
const PROGRAM_DATA = env('ProgramData', 'C:\\ProgramData');
const TEMP = env('TEMP', os.tmpdir());
const DATA_DIR = path.join(ROAMING, 'CleanerPro');

module.exports = { env, SYSTEM_ROOT, LOCAL, ROAMING, PROGRAM_DATA, TEMP, DATA_DIR };
