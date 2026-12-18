package com.workstation.app

import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Test

class WatchBusTest {
    private val messages = mutableListOf<JSONObject>()
    private val receiver = WatchBus.Receiver { messages.add(it) }

    @After fun drainAndDetach() {
        WatchBus.attach(receiver)
        WatchBus.detach(receiver)
    }

    @Test fun keepsLastFiftyCommandsThenDeliversOnlyLatestPulse() {
        repeat(55) { i ->
            WatchBus.watchCommand("""{"type":"next","index":$i}""")
            WatchBus.watchCommand("""{"type":"hr","bpm":${80 + i}}""")
        }
        WatchBus.attach(receiver)
        assertEquals(51, messages.size)
        messages.take(50).forEachIndexed { index, message ->
            assertEquals("watch_cmd", message.getString("kind"))
            assertEquals(index + 5, JSONObject(message.getString("payload")).getInt("index"))
        }
        assertEquals("""{"type":"hr","bpm":134}""", messages.last().getString("payload"))
        WatchBus.detach(receiver)
        WatchBus.attach(receiver)
        assertEquals(51, messages.size)
    }

    @Test fun postSharesQueueWithCommandsAndDeliversImmediatelyWhenAttached() {
        WatchBus.watchCommand("""{"type":"old"}""")
        repeat(50) { WatchBus.post(JSONObject().put("index", it)) }
        WatchBus.attach(receiver)
        assertEquals((0..49).toList(), messages.map { it.getInt("index") })
        val workout = WatchWorkouts.message("{}")
        WatchBus.post(workout)
        assertSame(workout, messages.last())
        WatchBus.watchCommand("""{"type":"hr"}""")
        assertEquals("""{"type":"hr"}""", messages.last().getString("payload"))
    }
}
