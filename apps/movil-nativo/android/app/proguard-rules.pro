# Reglas de R8 para release.
#
# Moshi con `KotlinJsonAdapterFactory` lee los nombres de los parámetros por
# reflexión. R8 los renombra y el resultado NO es un error de compilación: es
# un `null` en un campo obligatorio en el teléfono del papá, solo en release.
# Por eso las clases de transporte se conservan enteras.
-keep class mx.accesoescuelas.movil.red.dto.** { *; }
-keepclassmembers class mx.accesoescuelas.movil.red.dto.** { <init>(...); }

# Metadatos de Kotlin: sin ellos el adaptador reflexivo no sabe qué parámetros
# tienen valor por omisión y falla al construir el objeto.
-keep class kotlin.Metadata { *; }
-keepclassmembers class ** {
    @com.squareup.moshi.Json <fields>;
}

# Retrofit conserva las firmas genéricas de las interfaces por reflexión.
-keepattributes Signature, InnerClasses, EnclosingMethod
-keepattributes RuntimeVisibleAnnotations, RuntimeVisibleParameterAnnotations
-keep,allowobfuscation,allowshrinking interface retrofit2.Call
-keep,allowobfuscation,allowshrinking class kotlin.coroutines.Continuation

# OkHttp arrastra referencias opcionales a Conscrypt/BouncyCastle que no se usan.
-dontwarn okhttp3.internal.platform.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
