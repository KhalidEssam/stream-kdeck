#!/usr/bin/env node
'use strict';

const fs   = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const { checkAgent } = require('../../../release/validate.cjs');
dotenv.config({ path: ['.env.local', '.env'].map(name => path.join(__dirname, '..', name)) });
checkAgent(process.env);

const REQUIRED = ['KDECK_API_URL'];
const OPTIONAL = ['KDECK_WEB_URL', 'KDECK_AGENT_UPDATE_BASE_URL', 'KDECK_AGENT_UPDATE_CHANNEL'];

const keys    = [...REQUIRED, ...OPTIONAL.filter((k) => process.env[k])];
if (process.env.KDECK_AGENT_UPDATES_DISABLED === '1') keys.push('KDECK_AGENT_UPDATES_DISABLED');
if (keys.some(key => /[\r\n]/.test(process.env[key]))) throw new Error('Invalid multiline release setting');
const lines   = keys.map((k) => `${k}=${process.env[k]}`).join('\n') + '\n';
const outPath = path.join(__dirname, '../dist/packaged.env');

fs.writeFileSync(outPath, lines, 'utf8');
console.log(`[write-env] Wrote ${outPath}`);
