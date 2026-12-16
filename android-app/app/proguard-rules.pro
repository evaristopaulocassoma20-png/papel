# Kotlinx Serialization
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.SerializationKt
-keep,includedescriptorclasses class ao.blochenmissao.app.model.**$$serializer { *; }
-keepclassmembers class ao.blochenmissao.app.model.** {
    *** Companion;
}
-keepclasseswithmembers class ao.blochenmissao.app.model.** {
    kotlinx.serialization.KSerializer serializer(...);
}
