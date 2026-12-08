package com.workstation.app

import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private fun w(vararg ex: LExercise) = LWorkout("w1", "Pierna", 1_000L, null, ex.toList())
private fun ex(id: String, sets: List<LSet>, rest: Int? = null, ss: String? = null) = LExercise(id, rest, ss, sets)
private fun set(weight: Double? = null, reps: Int? = null, done: Boolean = false, type: String = "normal") = LSet(type, weight, reps, null, done)
private fun lib(vararg e: LibExercise) = Library(0, "kg", 90, e.toList(), emptyList(), emptyMap(), emptyList())

class LocalTest {
    @After
    fun reset() {
        weightUnit = "kg"
    }

    @Test
    fun `toggleSet rellena con la sesion previa y devuelve el descanso`() {
        val prev = listOf(set(60.0, 10, true, "warmup"), set(100.0, 5, true))
        val work = w(ex("sq", listOf(set(type = "warmup"), set()), rest = 120))
        val (n, rest) = toggleSet(work, 0, 1, prev, 90)
        assertEquals(100.0, n.exercises[0].sets[1].weight)
        assertEquals(5, n.exercises[0].sets[1].reps)
        assertTrue(n.exercises[0].sets[1].done)
        assertEquals(120, rest)
        val (n2, _) = toggleSet(work, 0, 0, prev, 90)
        assertEquals(60.0, n2.exercises[0].sets[0].weight)
    }

    @Test
    fun `toggleSet respeta lo indicado, usa el descanso por defecto y desmarca sin descanso`() {
        val work = w(ex("sq", listOf(set(50.0, null))))
        val (n, rest) = toggleSet(work, 0, 0, listOf(set(100.0, 5, true)), 90, reps = 8)
        assertEquals(50.0, n.exercises[0].sets[0].weight)
        assertEquals(8, n.exercises[0].sets[0].reps)
        assertEquals(90, rest)
        val (u, r0) = toggleSet(n, 0, 0, emptyList(), 90)
        assertFalse(u.exercises[0].sets[0].done)
        assertEquals(0, r0)
        assertEquals(work to 0, toggleSet(work, 5, 0, emptyList(), 90))
        assertEquals(work to 0, toggleSet(work, 0, 5, emptyList(), 90))
    }

    @Test
    fun `toggleSet en superserie encadena el descanso hasta el ultimo ejercicio pendiente`() {
        val work = w(ex("a", listOf(set(), set()), 60, "s"), ex("b", listOf(set(), set()), 45, "s"))
        assertEquals(0, toggleSet(work, 0, 0, emptyList(), 90).second)
        val (afterA, _) = toggleSet(work, 0, 0, emptyList(), 90)
        // B no tiene series hechas: tras la ultima serie de B no queda nadie detras y se descansa
        assertEquals(45, toggleSet(afterA, 1, 0, emptyList(), 90).second)
        val done = w(ex("a", listOf(set(done = true)), 60, "s"), ex("b", listOf(set(done = true)), 45, "s"))
        assertEquals(60, toggleSet(done.copy(exercises = listOf(done.exercises[0].copy(sets = listOf(set()))) + done.exercises[1]), 0, 0, emptyList(), 90).second)
    }

    @Test
    fun `nextPendingSet recorre ejercicios y alterna en superseries`() {
        assertNull(nextPendingSet(w()))
        assertNull(nextPendingSet(w(ex("a", listOf(set(done = true))))))
        assertEquals(Cursor(0, 1), nextPendingSet(w(ex("a", listOf(set(done = true), set())))))
        val ss = w(ex("a", listOf(set(done = true), set()), ss = "s"), ex("b", listOf(set(), set()), ss = "s"))
        assertEquals(Cursor(1, 0), nextPendingSet(ss))
        val ss2 = w(ex("a", listOf(set(done = true), set()), ss = "s"), ex("b", listOf(set(done = true), set()), ss = "s"))
        assertEquals(Cursor(0, 1), nextPendingSet(ss2))
        val skip = w(ex("a", listOf(set(done = true))), ex("b", listOf(set())))
        assertEquals(Cursor(1, 0), nextPendingSet(skip))
    }

    @Test
    fun `finishWorkout conserva solo series hechas y devuelve null si no hay`() {
        val work = w(ex("a", listOf(set(done = true), set())), ex("b", listOf(set())))
        val f = finishWorkout(work.copy(restEnd = 5, restTotal = 9), 2_000L)!!
        assertEquals(1, f.exercises.size)
        assertEquals(1, f.exercises[0].sets.size)
        assertEquals(2_000L, f.endedAt)
        assertNull(f.restEnd)
        assertEquals(0, f.restTotal)
        assertNull(finishWorkout(w(ex("b", listOf(set()))), 2_000L))
    }

    @Test
    fun `summarize cuenta series efectivas y no suma carga en asistidos`() {
        val work = w(
            ex("sq", listOf(set(20.0, 10, true, "warmup"), set(100.0, 5, true), set(100.0, 5, false), set(null, 3, true))),
            ex("pull", listOf(set(30.0, 8, true))),
        ).copy(endedAt = 9L)
        val l = lib(LibExercise("sq", "Sentadilla", "weight_reps"), LibExercise("pull", "Dominadas", "assisted"))
        val r = summarize(work, l)
        assertEquals(3, r.sets)
        assertEquals(500.0, r.volume, 0.0)
        assertEquals(9L, r.end)
        assertEquals(740.0, summarize(work, null).volume, 0.0)
    }

    @Test
    fun `heartRateSummary filtra lecturas imposibles y muestrea`() {
        assertNull(heartRateSummary(listOf(0 to 100)))
        assertNull(heartRateSummary(listOf(0 to 20, 1 to 250, -1 to 100, 2 to 100)))
        val h = heartRateSummary(listOf(0 to 100, 1 to 20, 2 to 140, 3 to 250))!!
        assertEquals(120, h.getInt("avg"))
        assertEquals(140, h.getInt("max"))
        assertEquals(100, h.getInt("min"))
        assertEquals(2, h.getJSONArray("samples").length())
        val big = heartRateSummary((0 until 1000).map { it to 100 })!!
        assertEquals(334, big.getJSONArray("samples").length())
    }

    @Test
    fun `parseLibrary lee biblioteca, rutinas y previos`() {
        val json = """{"sentAt":5,"unit":"lb","defaultRest":60,
          "exercises":[{"id":"sq","name":"Sentadilla","kind":"weight_reps","m":{"quads":80}}],
          "routines":[{"id":"r","name":"A","folder":null,"exercises":[{"id":"sq","rest":null,"ss":"s","sets":[{"t":"warmup","w":20,"r":10},{"w":100.5,"r":5}]}]}],
          "prev":{"sq":[{"w":90,"r":6}]},
          "recent":[{"id":"x","name":"N","start":10,"end":null,"sets":3,"volume":1200}]}"""
        val l = parseLibrary(json)!!
        assertEquals("lb", l.unit)
        assertEquals(60, l.defaultRest)
        assertEquals(mapOf("quads" to 80), l.byId["sq"]!!.muscles)
        val r = l.routines.single()
        assertNull(r.folder)
        assertNull(r.exercises[0].restSec)
        assertEquals("s", r.exercises[0].supersetId)
        assertEquals("warmup", r.exercises[0].sets[0].type)
        assertEquals(100.5, r.exercises[0].sets[1].weight)
        assertEquals(90.0, l.prev["sq"]!![0].weight)
        assertNull(l.recent[0].end)
        assertEquals(1200.0, l.recent[0].volume, 0.0)
        assertNull(parseLibrary("no es json"))
        assertEquals("kg", parseLibrary("""{"unit":"x"}""")!!.unit)
    }

    @Test
    fun `parseLibrary lee end de recent y trata null como ausente`() {
        val l = parseLibrary("""{"recent":[{"id":"a","name":"A","start":1,"end":7},{"id":"b","name":"B","start":2,"end":null}]}""")!!
        assertEquals(7L, l.recent[0].end)
        assertNull(l.recent[1].end)
    }

    @Test
    fun `parseLocalWorkout lee un entreno con null explicitos`() {
        val json = """{"id":"w","name":"N","startedAt":"2026-01-01T00:00:00Z","routineId":null,
          "exercises":[{"exerciseId":"sq","restSec":null,"supersetId":null,"sets":[{"type":"normal","weight":null,"reps":5,"done":true}]}],
          "restEnd":null,"restTotal":30,"hr":[[1,100],[2,110]]}"""
        val x = parseLocalWorkout(json)!!
        assertNull(x.restEnd)
        assertNull(x.routineId)
        assertNull(x.exercises[0].restSec)
        assertNull(x.exercises[0].sets[0].weight)
        assertEquals(5, x.exercises[0].sets[0].reps)
        assertEquals(30, x.restTotal)
        assertEquals(listOf(1 to 100, 2 to 110), x.hr)
        assertEquals(1_767_225_600_000L, x.startedAt)
        assertEquals(77L, parseLocalWorkout(json.replace("\"restEnd\":null", "\"restEnd\":77"))!!.restEnd)
        assertNull(parseLocalWorkout("{}"))
    }

    @Test
    fun `toJson y parseLocalWorkout son inversos con datos locales`() {
        val orig = w(ex("sq", listOf(set(100.0, 5, true)), 90, "s")).copy(restEnd = 5L, restTotal = 30, hr = listOf(1 to 100))
        val back = parseLocalWorkout(orig.toJson(local = true).toString())!!
        assertEquals(orig, back)
        val remote = orig.copy(hr = listOf(0 to 100, 1 to 120)).toJson(local = false)
        assertNotNull(remote.optJSONObject("heartRate"))
        assertFalse(remote.has("restEnd"))
    }

    @Test
    fun `formatWeight respeta la unidad`() {
        assertEquals("–", formatWeight(null))
        assertEquals("100", formatWeight(100.0))
        assertEquals("2.5", formatWeight(2.5).replace(',', '.'))
        weightUnit = "lb"
        assertEquals("220.5", formatWeight(100.0).replace(',', '.'))
    }
}

class ModelTest {
    @Test
    fun `parseState lee estado activo con null explicitos`() {
        val json = """{"sentAt":3,"unit":"lb","routines":[{"id":"r","name":"A","exercises":4}],
          "active":{"id":"w","name":"N","startedAt":1,"restEnd":null,"restTotal":0,"cursor":{"ei":0,"si":1},"setsDone":1,"setsTotal":2,
          "exercises":[{"id":"sq","name":"Sent","kind":"reps","superset":true,"sets":[{"type":"warmup","weight":null,"reps":5,"done":true,"prevWeight":50.5,"prevReps":null}]}]}}"""
        val s = parseState(json)!!
        assertEquals("lb", s.unit)
        assertEquals(4, s.routines[0].exercises)
        val a = s.active!!
        assertNull(a.restEnd)
        assertEquals(Cursor(0, 1), a.cursor)
        val set = a.exercises[0].sets[0]
        assertNull(set.weight)
        assertEquals(50.5, set.prevWeight)
        assertNull(set.prevReps)
        assertTrue(a.exercises[0].superset)
        assertEquals(9L, parseState(json.replace("\"restEnd\":null", "\"restEnd\":9"))!!.active!!.restEnd)
    }

    @Test
    fun `parseState sin activo o con basura`() {
        val s = parseState("""{"sentAt":1}""")!!
        assertNull(s.active)
        assertEquals("kg", s.unit)
        assertTrue(s.routines.isEmpty())
        assertNull(parseState("xx"))
        assertTrue(JSONObject(Cmd.finish().toString()).getString("type") == "finish")
    }
}
