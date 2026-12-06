# Verano en San Isidro

Juego en primera persona: arregla la vieja camioneta del abuelo en un pueblo de la sierra,
trabaja, recorre el valle en moto y modifica la pickup.

## Estructura

- `www/` — el juego (HTML + JavaScript + three.js incluido). **Aquí se hacen los cambios.**
- `android/` — la app de Android que empaqueta `www/` dentro del APK.
- `.github/workflows/android.yml` — compila el APK en GitHub y lo publica como Release.

## Cómo se actualiza

1. Sube cambios a la rama `main` (por ejemplo, editando archivos de `www/`).
2. GitHub Actions compila un APK nuevo y crea un Release `vN` con el archivo.
3. Al abrir la app, el menú muestra **Hay una versión nueva → Actualizar**. La app descarga
   el APK y Android pide instalarlo. La partida guardada se conserva.

La primera vez, descarga el APK desde la sección **Releases** del repositorio
y permite "instalar apps desconocidas" para tu navegador o administrador de archivos.

## Firma del APK

Todas las versiones deben firmarse con la misma llave para que cada actualización se instale
encima de la anterior. La llave **no** está en el repositorio: GitHub la toma del secreto
`KEYSTORE_BASE64` (*Settings → Secrets and variables → Actions → New repository secret*),
que es el archivo `verano.jks` convertido a texto base64. Guarda una copia de `verano.jks`:
si se pierde, habrá que desinstalar el juego para instalar versiones firmadas con otra llave.

## Compilar en tu computadora

```
cd android
./gradlew assembleRelease
```

Requiere JDK 17, el SDK de Android (plataforma 35) y tu `verano.jks` en `android/keystore/`.

three.js © 2010-2023 Three.js Authors, licencia MIT (`www/vendor/three/LICENSE`).
