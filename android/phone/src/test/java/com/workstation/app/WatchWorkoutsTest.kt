package com.workstation.app

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class WatchWorkoutsTest {
    @Test fun workoutMessagePreservesPayloadAndId() {
        val json = """{"id":"w1","sets":[]}"""
        val message = WatchWorkouts.message(json)
        assertEquals("watch_workout", message.getString("kind"))
        assertEquals(json, message.getString("payload"))
        assertEquals("w1", WatchWorkouts.idOf(json))
        assertNull(WatchWorkouts.idOf("{}"))
        assertNull(WatchWorkouts.idOf("{"))
    }

    @Test fun revokePendingSkipsInvalidKeysAndKeepsRetriesAndNewEntries() {
        val entries = JSONArray("""[
            {}, {"apiKey":"","until":20}, {"apiKey":"expired","until":10},
            {"apiKey":"ok","until":20}, {"apiKey":"retry","until":20}
        ]""")
        val calls = mutableListOf<String>()
        val done = WatchWorkouts.completedKeys(entries, 10L) {
            calls.add(it.getString("apiKey"))
            it.getString("apiKey") == "ok"
        }
        assertEquals(listOf("ok", "retry"), calls)
        assertEquals(setOf("expired", "ok"), done)
        entries.put(JSONObject().put("apiKey", "new"))
        val left = WatchWorkouts.remaining(entries, done)
        assertEquals(2, left.length())
        assertEquals("retry", left.getJSONObject(0).getString("apiKey"))
        assertEquals("new", left.getJSONObject(1).getString("apiKey"))
    }

    @Test fun revokePendingDropsCorruptionEvenWithoutCompletedKeys() {
        val left = WatchWorkouts.remaining(JSONArray("[{}]"), emptySet())
        assertEquals(0, left.length())
    }
}
