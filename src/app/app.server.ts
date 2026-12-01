import { mergeApplicationConfig, ApplicationConfig } from '@angular/core';
import { provideServerRendering } from '@angular/platform-server';
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app.config';
import { AppComponent } from './app.component';

const serverConfig: ApplicationConfig = mergeApplicationConfig(appConfig, {
  providers: [provideServerRendering()]
});

/**
 * Default export is the SSR bootstrap function used by the Angular prerender
 * build target. It bootstraps AppComponent with the merged server config.
 */
export default () => bootstrapApplication(AppComponent, serverConfig);
