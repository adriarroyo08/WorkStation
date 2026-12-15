package com.workstation.app

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WatchUiTest {
    /** Relación de contraste WCAG 2.x entre dos colores opacos. */
    private fun contrast(a: Color, b: Color): Double {
        val l1 = a.luminance().toDouble()
        val l2 = b.luminance().toDouble()
        return (maxOf(l1, l2) + 0.05) / (minOf(l1, l2) + 0.05)
    }

    private fun assertAA(name: String, fg: Color, bg: Color) {
        val ratio = contrast(fg, bg)
        assertTrue("$name: contraste ${"%.2f".format(ratio)}:1, AA pide al menos 4,5:1", ratio >= 4.5)
    }

    @Test
    fun `el texto sobre el acento cumple AA`() {
        assertAA("onPrimary sobre primary", WatchColors.onPrimary, WatchColors.primary)
        assertAA("onSecondary sobre secondary", WatchColors.onSecondary, WatchColors.secondary)
        assertAA("onPrimary sobre primaryVariant", WatchColors.onPrimary, WatchColors.primaryVariant)
    }

    @Test
    fun `el acento y el texto atenuado se leen sobre las superficies del reloj`() {
        for (bg in listOf(WatchColors.background, WatchColors.surface)) {
            assertAA("onSurface", WatchColors.onSurface, bg)
            assertAA("onSurfaceVariant", WatchColors.onSurfaceVariant, bg)
            assertAA("acento como texto", Accent, bg)
        }
    }

    @Test
    fun `la variante corta va aparte`() {
        assertEquals("Press de banca" to "(barra)", splitVariant("Press de banca (barra)"))
        assertEquals("Press de banca" to "(mancuernas)", splitVariant("Press de banca (mancuernas)"))
        assertEquals("Sentadilla" to "(Smith)", splitVariant("Sentadilla (Smith)"))
    }

    @Test
    fun `sin variante o con paréntesis largo el nombre queda entero`() {
        assertEquals("Press de banca agarre cerrado", splitVariant("Press de banca agarre cerrado").first)
        assertNull(splitVariant("Press de banca agarre cerrado").second)
        assertNull(splitVariant("Seal row (remo tumbado en banco alto)").second)
        assertNull(splitVariant("(barra)").second)
    }
}
