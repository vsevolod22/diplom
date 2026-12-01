const typescript = require('typescript');

module.exports = {
  process(sourceText, sourcePath) {
    const transpiled = typescript.transpileModule(sourceText, {
      compilerOptions: {
        module: typescript.ModuleKind.CommonJS,
        target: typescript.ScriptTarget.ES2020,
        esModuleInterop: true,
        sourceMap: true,
        inlineSources: true,
      },
      fileName: sourcePath,
    });

    return { code: transpiled.outputText };
  },
};
