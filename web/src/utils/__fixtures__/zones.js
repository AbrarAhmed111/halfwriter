const { TestEnvironment } = require('jest-environment-node')

/** Lets a test move to another time zone. Tests get a copy of process.env, which changes no clock. */
module.exports = class extends TestEnvironment {
  async setup() {
    await super.setup()
    const { TZ } = process.env
    this.global.setZone = zone => {
      if (zone ?? TZ) process.env.TZ = zone ?? TZ
      else delete process.env.TZ
    }
  }
  async teardown() {
    this.global.setZone()
    await super.teardown()
  }
}
