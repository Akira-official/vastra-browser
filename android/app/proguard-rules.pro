# GeckoView ships its own consumer rules; keep our Gecko delegates' reflective bits safe.
-keep class org.mozilla.geckoview.** { *; }
-dontwarn org.mozilla.**

# Credential Manager loads its Play Services provider by reflection.
-if class androidx.credentials.CredentialManager
-keep class androidx.credentials.playservices.** { *; }
