# EPR Monitoring App

A DHIS2 web application for monitoring **epidemic-prone disease (EPR)**
surveillance data. It pulls weekly reporting and case data from the DHIS2
Analytics API and presents epidemic threshold charts (alert / action lines) and
drill-down tables across organisation-unit levels (region → county →
sub-county → facility).

This is a modern rewrite of the legacy jQuery/Bootstrap/Highcharts app, built on
the [DHIS2 Application Platform](https://github.com/dhis2/app-platform) and
[App Runtime](https://developers.dhis2.org/docs/app-runtime/getting-started) with
React + TypeScript. It installs and runs as a first-class DHIS2 app and
authenticates via the host instance's session cookie.

## Requirements

- Node.js 20
- [Yarn](https://classic.yarnpkg.com/) 1.x (this repo uses `yarn@1.22.22`)
- Access to a DHIS2 instance (`minDHIS2Version: 2.38`)

## Available Scripts

In the project directory, you can run:

### `yarn start`

Runs the app in development mode.<br />
Open [http://localhost:3000](http://localhost:3000) to view it in the browser.

The page will reload if you make edits.<br />
You will also see any lint errors in the console.

### `yarn test`

Launches the test runner and runs all available tests found in `/src`.<br />

See the section about [running tests](https://developers.dhis2.org/docs/app-platform/scripts/test) for more information.

### `yarn build`

Builds the app for production to the `build` folder.<br />
It correctly bundles React in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.<br />
A deployable `.zip` file can be found in `build/bundle` (named
`<app-name>-<version>.zip`, e.g. `epr-monitoring-app-1.0.0.zip`)!

See the section about [building](https://developers.dhis2.org/docs/app-platform/scripts/build) for more information.

### `yarn deploy`

Deploys the built app in the `build` folder to a running DHIS2 instance.<br />
This command will prompt you to enter a server URL as well as the username and password of a DHIS2 user with the App Management authority.<br/>
You must run `yarn build` before running `yarn deploy`.<br />

See the section about [deploying](https://developers.dhis2.org/docs/app-platform/scripts/deploy) for more information.

## Configuration

App metadata (name, title, entry point, minimum DHIS2 version, custom
authorities, and datastore namespaces) is defined in
[`d2.config.js`](./d2.config.js). The release version is read from
[`package.json`](./package.json).

## Releases

Releases are automated by the GitHub Actions workflow at
[`.github/workflows/release.yml`](./.github/workflows/release.yml).

On every push to `master` (or a manual `workflow_dispatch` run) the workflow:

1. Sets up Node 20 and installs dependencies with `yarn install --frozen-lockfile`.
2. Builds the app with `yarn build` (`d2-app-scripts build`).
3. Derives the release tag `v<version>` from `package.json` and the app slug from
   `d2.config.js`.
4. Publishes the generated `build/bundle/<slug>-<version>.zip` as a GitHub
   Release under that tag.

If a release tag already exists the workflow skips publishing. **To cut a new
release, bump `version` in `package.json`** and push to `master`.

## Learn More

You can learn more about the platform in the [DHIS2 Application Platform Documentation](https://developers.dhis2.org/docs/app-platform/getting-started).

You can learn more about the runtime in the [DHIS2 Application Runtime Documentation](https://developers.dhis2.org/docs/app-runtime/getting-started).

To learn React, check out the [React documentation](https://reactjs.org/).
