import path from "node:path";
import ts from "typescript";

const projectRoot = process.cwd();
const sourceRoot = path.resolve(projectRoot, "src");
const outputRoot = path.resolve(projectRoot, ".next/jobs");
const configPath = ts.findConfigFile(projectRoot, ts.sys.fileExists, "tsconfig.json");
if (!configPath) throw new Error("Could not find tsconfig.json");

const config = ts.readConfigFile(configPath, ts.sys.readFile);
if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, "\n"));
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, projectRoot);
const options = {
  ...parsed.options,
  module: ts.ModuleKind.CommonJS,
  moduleResolution: ts.ModuleResolutionKind.Node10,
  target: ts.ScriptTarget.ES2022,
  rootDir: sourceRoot,
  outDir: outputRoot,
  noEmit: false,
  noEmitOnError: true,
  incremental: false,
  sourceMap: false,
  declaration: false,
};
const entry = path.resolve(sourceRoot, "jobs/worker.ts");
const program = ts.createProgram([entry], options);
const diagnostics = ts.getPreEmitDiagnostics(program);
if (diagnostics.length) {
  console.error(ts.formatDiagnosticsWithColorAndContext(diagnostics, {
    getCurrentDirectory: ts.sys.getCurrentDirectory,
    getCanonicalFileName: (fileName) => fileName,
    getNewLine: () => ts.sys.newLine,
  }));
  process.exitCode = 1;
} else {
  const rewriteAliases = (context) => (sourceFile) => {
    function visit(node) {
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier) &&
        (node.moduleSpecifier.text.startsWith("~/") || node.moduleSpecifier.text === "server-only")
      ) {
        const resolved = node.moduleSpecifier.text === "server-only"
          ? path.resolve(sourceRoot, "jobs/server-only.ts")
          : ts.resolveModuleName(
              node.moduleSpecifier.text,
              sourceFile.fileName,
              parsed.options,
              ts.sys,
            ).resolvedModule?.resolvedFileName;
        if (!resolved) throw new Error(`Could not resolve ${node.moduleSpecifier.text}`);
        const sourceOutput = path.join(outputRoot, path.relative(sourceRoot, sourceFile.fileName)).replace(/\.tsx?$/, ".js");
        const targetOutput = path.join(outputRoot, path.relative(sourceRoot, resolved)).replace(/\.tsx?$/, ".js");
        let relativeModule = path.relative(path.dirname(sourceOutput), targetOutput).replaceAll(path.sep, "/");
        if (!relativeModule.startsWith(".")) relativeModule = `./${relativeModule}`;
        const specifier = context.factory.createStringLiteral(relativeModule);
        if (ts.isImportDeclaration(node)) {
          return context.factory.updateImportDeclaration(
            node,
            node.modifiers,
            node.importClause,
            specifier,
            node.attributes,
          );
        }
        return context.factory.updateExportDeclaration(
          node,
          node.modifiers,
          node.isTypeOnly,
          node.exportClause,
          specifier,
          node.attributes,
        );
      }
      return ts.visitEachChild(node, visit, context);
    }
    return ts.visitNode(sourceFile, visit);
  };

  const emit = program.emit(undefined, undefined, undefined, undefined, {
    before: [rewriteAliases],
  });
  if (emit.emitSkipped || emit.diagnostics.length) {
    console.error(ts.formatDiagnosticsWithColorAndContext(emit.diagnostics, {
      getCurrentDirectory: ts.sys.getCurrentDirectory,
      getCanonicalFileName: (fileName) => fileName,
      getNewLine: () => ts.sys.newLine,
    }));
    process.exitCode = 1;
  }
}
