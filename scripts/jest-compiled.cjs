const { readFileSync } = require('node:fs');
const { join, relative } = require('node:path');

module.exports = {
  process(_source, filename, { config, transformerConfig }) {
    const file = relative(config.rootDir, filename).replace(/\.tsx?$/, '.js');
    return { code: readFileSync(join(transformerConfig.outDir, file), 'utf8') };
  },
};
