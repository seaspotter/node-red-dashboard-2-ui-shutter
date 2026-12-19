const test = require('node:test')
const assert = require('node:assert')
const register = require('../nodes/ui-shutter.js')

// minimal fake of the Node-RED + Dashboard runtime, enough to drive the node
function createNode (config) {
    const saved = []
    const warnings = []
    let evts
    const RED = {
        nodes: {
            createNode (node) { node.warn = (m) => warnings.push(m); node.error = () => {} },
            getNode: () => ({
                getBase: () => ({ stores: { data: { save: (b, n, s) => saved.push(s) } } }),
                register: (n, c, e) => { evts = e }
            }),
            registerType (name, ctor) { RED.ctor = ctor }
        },
        util: {
            evaluateNodeProperty: (v, t) => (t === 'bool' ? v === 'true' : v),
            getMessageProperty: (msg, prop) => msg[prop]
        }
    }
    register(RED)
    const node = {}
    RED.ctor.call(node, { group: 'g', upValue: 'false', downValue: 'true', stopValue: 'true', ...config })
    return { node, evts, saved, warnings }
}

test('up/down/stop go to the right outputs with configured values', () => {
    const { evts } = createNode({})
    assert.deepStrictEqual(evts.beforeSend({ shutterAction: 'up' }), [{ payload: false, action: 'up' }, null, null])
    assert.deepStrictEqual(evts.beforeSend({ shutterAction: 'down' })[0].payload, true)
    assert.strictEqual(evts.beforeSend({ shutterAction: 'stop' })[1].action, 'stop')
})

test('configured topic is added to outputs', () => {
    const { evts } = createNode({ topic: 'blind/1' })
    assert.strictEqual(evts.beforeSend({ shutterAction: 'up' })[0].topic, 'blind/1')
})

test('position is clamped; non-numeric is dropped with a warning', () => {
    const { evts, warnings } = createNode({})
    assert.strictEqual(evts.beforeSend({ shutterAction: 'position', value: 150 })[2].payload, 100)
    assert.deepStrictEqual(evts.beforeSend({ shutterAction: 'position', value: 'abc' }), [null, null, null])
    assert.strictEqual(warnings.length, 2)
})

test('slats only exist on blinds (4 outputs)', () => {
    const shutter = createNode({ shutterType: 'shutter' })
    assert.deepStrictEqual(shutter.evts.beforeSend({ shutterAction: 'slats', value: 5 }), [null, null, null])
    const blind = createNode({ shutterType: 'blind' })
    assert.strictEqual(blind.evts.beforeSend({ shutterAction: 'slats', value: 5 })[3].payload, 5)
})

test('input messages merge position and slats across messages', () => {
    const { evts } = createNode({ shutterType: 'blind' })
    evts.onInput({ payload: 40 })
    const msg = { slats: 70 }
    evts.onInput(msg)
    assert.strictEqual(msg.position, 40)
    assert.strictEqual(msg.slats, 70)
})

test('messages without status data are left alone', () => {
    const { evts, saved } = createNode({})
    const msg = { enabled: true }
    evts.onInput(msg)
    assert.strictEqual(msg.position, undefined)
    assert.strictEqual(saved.length, 0)
})
