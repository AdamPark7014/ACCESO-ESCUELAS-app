// La app del papá. Un solo módulo, `:app`.
//
// Se queda fuera de los `workspaces` de npm de la raíz a propósito: aquí no
// hay package.json, no hay TypeScript y `npm run typecheck` no tiene nada que
// mirar. La raíz solo aporta los scripts `movil:*`, que llaman a PowerShell.

pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    // Que un módulo declare su propio repositorio es la forma de que una
    // dependencia entre por un sitio que nadie revisó. Con FAIL_ON_PROJECT_REPOS
    // la compilación se rompe en vez de resolverla en silencio.
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "AccesoEscuelasMovil"
include(":app")
